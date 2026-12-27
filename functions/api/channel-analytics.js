import { ensureD1Schema } from "../lib/db.js";
import { getSessionUser } from "../lib/auth.js";
import { decryptSecret, encryptSecret } from "../lib/crypto.js";
import { jsonResponse } from "../lib/http.js";

async function refreshYouTubeAccessToken(env, row, accessToken, refreshToken) {
  const nowSec = Math.floor(Date.now() / 1000);
  if (row.oauth_expires_at && row.oauth_expires_at - 60 > nowSec && accessToken) {
    return accessToken;
  }
  if (!refreshToken || !env?.GOOGLE_CLIENT_ID || !env?.GOOGLE_CLIENT_SECRET) {
    return accessToken;
  }
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: String(env.GOOGLE_CLIENT_ID || "").trim(),
        client_secret: String(env.GOOGLE_CLIENT_SECRET || "").trim(),
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    if (!res.ok) return accessToken;
    const data = await res.json();
    if (!data?.access_token) return accessToken;

    const newExp = nowSec + (Number(data.expires_in) || 3600);
    const enc = await encryptSecret(env, data.access_token);
    await env.DB.prepare(
      "UPDATE platform_connections SET oauth_access_token = ?, oauth_expires_at = ?, updated_at = ? WHERE id = ?"
    )
      .bind(enc, newExp, new Date().toISOString(), row.id)
      .run();
    return data.access_token;
  } catch {
    return accessToken;
  }
}

async function fetchYouTubeStats(env, row) {
  const access = await decryptSecret(env, row.oauth_access_token);
  const refresh = await decryptSecret(env, row.oauth_refresh_token);
  const token = await refreshYouTubeAccessToken(env, row, access, refresh);

  if (!token) {
    return {
      connected: true,
      live: false,
      handle: row.handle || row.display_name || "YouTube Channel",
      accountUrl: row.account_url || "",
      note: "Channel handle saved. Connect YouTube OAuth in Accounts to pull live subscribers & video views.",
      metrics: null,
      recentVideos: [],
    };
  }

  try {
    const chRes = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!chRes.ok) {
      return {
        connected: true,
        live: false,
        handle: row.handle || row.display_name || "YouTube Channel",
        accountUrl: row.account_url || "",
        note: "YouTube token needs refresh. Reconnect YouTube in Accounts to load live channel stats.",
        metrics: null,
        recentVideos: [],
      };
    }
    const chData = await chRes.json();
    const item = chData?.items?.[0];
    if (!item) {
      return {
        connected: true,
        live: false,
        handle: row.handle || "YouTube",
        accountUrl: row.account_url || "",
        note: "No YouTube channel found on this Google account.",
        metrics: null,
        recentVideos: [],
      };
    }

    const stats = item.statistics || {};
    const snippet = item.snippet || {};

    // Fetch recent uploaded videos
    let recentVideos = [];
    try {
      const searchRes = await fetch(
        "https://www.googleapis.com/youtube/v3/search?part=snippet&forMine=true&type=video&order=date&maxResults=6",
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (searchRes.ok) {
        const sData = await searchRes.json();
        const ids = (sData?.items || []).map((v) => v?.id?.videoId).filter(Boolean);
        if (ids.length > 0) {
          const vidRes = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(ids.join(","))}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (vidRes.ok) {
            const vData = await vidRes.json();
            recentVideos = (vData?.items || []).map((v) => ({
              id: v.id,
              title: v.snippet?.title || "Untitled Video",
              publishedAt: v.snippet?.publishedAt || "",
              thumbnail: v.snippet?.thumbnails?.medium?.url || "",
              views: Number(v.statistics?.viewCount || 0),
              likes: Number(v.statistics?.likeCount || 0),
              comments: Number(v.statistics?.commentCount || 0),
              url: `https://youtube.com/watch?v=${v.id}`,
            }));
          }
        }
      }
    } catch {
      // Recent videos optional
    }

    return {
      connected: true,
      live: true,
      handle: snippet.customUrl || row.handle || snippet.title || "YouTube Channel",
      displayName: snippet.title || row.display_name || "",
      avatar: snippet.thumbnails?.default?.url || "",
      accountUrl: row.account_url || `https://youtube.com/channel/${item.id}`,
      metrics: {
        subscribers: Number(stats.subscriberCount || 0),
        totalViews: Number(stats.viewCount || 0),
        videoCount: Number(stats.videoCount || 0),
      },
      recentVideos,
    };
  } catch {
    return {
      connected: true,
      live: false,
      handle: row.handle || "YouTube Channel",
      accountUrl: row.account_url || "",
      note: "Could not reach YouTube Data API right now.",
      metrics: null,
      recentVideos: [],
    };
  }
}

async function fetchInstagramStats(env, row) {
  const token =
    (await decryptSecret(env, row.page_access_token)) ||
    (await decryptSecret(env, row.oauth_access_token));
  const igUserId = String(row.ig_user_id || "").trim();

  if (!token || !igUserId) {
    return {
      connected: true,
      live: false,
      handle: row.handle || row.display_name || "Instagram Profile",
      accountUrl: row.account_url || "",
      note: "Profile handle saved. Connect Instagram Business/Creator OAuth in Accounts to pull live followers & Reels insights.",
      metrics: null,
      recentVideos: [],
    };
  }

  try {
    const profRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}?fields=username,name,followers_count,follows_count,media_count,profile_picture_url&access_token=${encodeURIComponent(token)}`
    );
    if (!profRes.ok) {
      return {
        connected: true,
        live: false,
        handle: row.handle || "Instagram",
        accountUrl: row.account_url || "",
        note: "Instagram token expired or missing permissions. Reconnect Instagram in Accounts.",
        metrics: null,
        recentVideos: [],
      };
    }
    const prof = await profRes.json();

    let recentVideos = [];
    try {
      const mediaRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media?fields=id,caption,like_count,comments_count,timestamp,permalink,thumbnail_url,media_type&limit=6&access_token=${encodeURIComponent(token)}`
      );
      if (mediaRes.ok) {
        const mData = await mediaRes.json();
        recentVideos = (mData?.data || []).map((m) => ({
          id: m.id,
          title: (m.caption || "Instagram Reel").slice(0, 72),
          publishedAt: m.timestamp || "",
          thumbnail: m.thumbnail_url || "",
          views: 0,
          likes: Number(m.like_count || 0),
          comments: Number(m.comments_count || 0),
          url: m.permalink || "",
        }));
      }
    } catch {
      // Optional
    }

    return {
      connected: true,
      live: true,
      handle: prof.username ? `@${prof.username}` : row.handle || "Instagram",
      displayName: prof.name || prof.username || "",
      avatar: prof.profile_picture_url || "",
      accountUrl: prof.username ? `https://instagram.com/${prof.username}` : row.account_url || "",
      metrics: {
        followers: Number(prof.followers_count || 0),
        following: Number(prof.follows_count || 0),
        posts: Number(prof.media_count || 0),
      },
      recentVideos,
    };
  } catch {
    return {
      connected: true,
      live: false,
      handle: row.handle || "Instagram",
      accountUrl: row.account_url || "",
      note: "Could not reach Meta Graph API right now.",
      metrics: null,
      recentVideos: [],
    };
  }
}

async function fetchFacebookStats(env, row) {
  const token =
    (await decryptSecret(env, row.page_access_token)) ||
    (await decryptSecret(env, row.oauth_access_token));
  const pageId = String(row.page_id || "").trim();

  if (!token || !pageId) {
    return {
      connected: true,
      live: false,
      handle: row.handle || row.display_name || "Facebook Page",
      accountUrl: row.account_url || "",
      note: "Facebook Page saved. Connect Facebook OAuth in Accounts to pull live Page followers & video views.",
      metrics: null,
      recentVideos: [],
    };
  }

  try {
    const pageRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=name,followers_count,fan_count,picture{url},link&access_token=${encodeURIComponent(token)}`
    );
    if (!pageRes.ok) {
      return {
        connected: true,
        live: false,
        handle: row.handle || "Facebook Page",
        accountUrl: row.account_url || "",
        note: "Facebook Page token expired. Reconnect Facebook in Accounts.",
        metrics: null,
        recentVideos: [],
      };
    }
    const page = await pageRes.json();

    let recentVideos = [];
    try {
      const vidRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos?fields=id,title,description,views,created_time,permalink_url&limit=6&access_token=${encodeURIComponent(token)}`
      );
      if (vidRes.ok) {
        const vData = await vidRes.json();
        recentVideos = (vData?.data || []).map((v) => ({
          id: v.id,
          title: (v.title || v.description || "Facebook Video").slice(0, 72),
          publishedAt: v.created_time || "",
          thumbnail: "",
          views: Number(v.views || 0),
          likes: 0,
          comments: 0,
          url: v.permalink_url ? `https://facebook.com${v.permalink_url}` : "",
        }));
      }
    } catch {
      // Optional
    }

    return {
      connected: true,
      live: true,
      handle: page.name || row.handle || "Facebook Page",
      displayName: page.name || "",
      avatar: page.picture?.data?.url || "",
      accountUrl: page.link || row.account_url || "",
      metrics: {
        followers: Number(page.followers_count || page.fan_count || 0),
        likes: Number(page.fan_count || 0),
        videos: recentVideos.length,
      },
      recentVideos,
    };
  } catch {
    return {
      connected: true,
      live: false,
      handle: row.handle || "Facebook Page",
      accountUrl: row.account_url || "",
      note: "Could not reach Facebook Graph API right now.",
      metrics: null,
      recentVideos: [],
    };
  }
}

export async function onRequestGet({ request, env }) {
  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);
  if (!user || !env?.DB) {
    return jsonResponse({
      signedIn: false,
      platforms: {
        youtube: { connected: false, live: false, recentVideos: [] },
        instagram: { connected: false, live: false, recentVideos: [] },
        facebook: { connected: false, live: false, recentVideos: [] },
      },
    });
  }

  const { results } = await env.DB.prepare(
    "SELECT * FROM platform_connections WHERE user_id = ?"
  )
    .bind(user.id)
    .all();

  const byPlatform = {};
  for (const r of results || []) {
    byPlatform[r.platform] = r;
  }

  const [youtube, instagram, facebook] = await Promise.all([
    byPlatform.youtube
      ? fetchYouTubeStats(env, byPlatform.youtube)
      : Promise.resolve({ connected: false, live: false, recentVideos: [] }),
    byPlatform.instagram
      ? fetchInstagramStats(env, byPlatform.instagram)
      : Promise.resolve({ connected: false, live: false, recentVideos: [] }),
    byPlatform.facebook
      ? fetchFacebookStats(env, byPlatform.facebook)
      : Promise.resolve({ connected: false, live: false, recentVideos: [] }),
  ]);

  return jsonResponse({
    signedIn: true,
    platforms: { youtube, instagram, facebook },
  });
}
