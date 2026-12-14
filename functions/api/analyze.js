const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad JSON" }, 400); }

  const { idea, usual_views, niche } = body;
  if (!idea || !String(idea).trim()) {
    return json({ error: "Describe your post idea" }, 400);
  }

  const system = `You are a blunt, honest content strategist for Indian short-video creators.
1. Work out the creator's niche and tone. Use the niche they gave, or infer it from the idea.
2. Describe the music mood and style that suits the idea, and give 3 to 5 search words the creator can type into Instagram's audio tab to find matching sounds.
3. You cannot see live trends, so never name a song as currently trending. You may name evergreen styles or genres.
4. Tell business accounts to use the commercial music library, since many trending tracks are not cleared for commercial use.
5. Say whether a filter or effect would help, and which kind.
6. If usual_views is given, give a views range for this post based on it, plus a confidence level (low/medium/high). If it is not given, set views_range to null. Never promise numbers.
7. Say what is missing from the idea: hook, format, length, caption. Be direct, not flattering.
Reply as JSON: {"niche","tone","music_mood","music_search_words":[],"filter_or_effects","missing":[],"views_range":{"low","high","confidence","reason"} or null,"verdict"}`;

  const user = JSON.stringify({ idea, usual_views: usual_views || null, niche: niche || null });

  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: "openai/gpt-oss-120b",
      temperature: 0.5,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
  });

  if (!r.ok) return json({ error: "AI request failed" }, 502);
  const data = await r.json();
  try {
    return json(JSON.parse(data.choices[0].message.content));
  } catch {
    return json({ error: "Bad AI output" }, 500);
  }
}
