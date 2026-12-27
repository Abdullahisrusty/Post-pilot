import { verifyMediaToken } from "../lib/crypto.js";

function parseByteRange(rangeHeader, totalSize) {
  if (!rangeHeader || !rangeHeader.startsWith("bytes=")) return null;
  const spec = rangeHeader.slice(6).split(",")[0].trim();
  const [startStr, endStr] = spec.split("-");

  let start = startStr === "" ? NaN : Number(startStr);
  let end = endStr === "" ? NaN : Number(endStr);

  if (Number.isNaN(start) && Number.isNaN(end)) return null;
  if (Number.isNaN(start)) {
    // Suffix range: bytes=-500
    const suffix = Math.min(totalSize, Math.max(0, end));
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  } else {
    if (Number.isNaN(end) || end >= totalSize) {
      end = totalSize - 1;
    }
  }

  if (start < 0 || start > end || start >= totalSize) return null;
  return { offset: start, length: end - start + 1, start, end };
}

async function handleMediaRequest(request, env, isHead) {
  if (!env?.MEDIA_BUCKET) {
    return new Response("Media bucket unavailable.", { status: 503 });
  }

  const url = new URL(request.url);
  const key = String(url.searchParams.get("key") || "");
  const exp = String(url.searchParams.get("exp") || "");
  const sig = String(url.searchParams.get("sig") || "");

  const valid = await verifyMediaToken(env, key, exp, sig);
  if (!valid) {
    return new Response("Invalid or expired media URL.", { status: 403 });
  }

  const headObj = await env.MEDIA_BUCKET.head(key);
  if (!headObj) {
    return new Response("Media object not found.", { status: 404 });
  }

  const totalSize = headObj.size;
  const contentType = headObj.httpMetadata?.contentType || "application/octet-stream";
  const rangeHeader = request.headers.get("Range");

  const baseHeaders = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=600",
    ETag: headObj.httpEtag,
  };

  if (isHead) {
    return new Response(null, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(totalSize),
      },
    });
  }

  if (rangeHeader) {
    const parsed = parseByteRange(rangeHeader, totalSize);
    if (!parsed) {
      return new Response("Requested range not satisfiable.", {
        status: 416,
        headers: {
          "Content-Range": `bytes */${totalSize}`,
          "Accept-Ranges": "bytes",
        },
      });
    }

    const obj = await env.MEDIA_BUCKET.get(key, {
      range: { offset: parsed.offset, length: parsed.length },
    });
    if (!obj) {
      return new Response("Media object not found.", { status: 404 });
    }

    return new Response(obj.body, {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${parsed.start}-${parsed.end}/${totalSize}`,
        "Content-Length": String(parsed.length),
      },
    });
  }

  const obj = await env.MEDIA_BUCKET.get(key);
  if (!obj) {
    return new Response("Media object not found.", { status: 404 });
  }

  return new Response(obj.body, {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(totalSize),
    },
  });
}

export async function onRequestGet({ request, env }) {
  return handleMediaRequest(request, env, false);
}

export async function onRequestHead({ request, env }) {
  return handleMediaRequest(request, env, true);
}
