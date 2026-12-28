function stripJsonFences(text) {
  const trimmed = String(text || "").trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callGroqJson(
  env,
  {
    system,
    user,
    temperature = 0.45,
    model = "openai/gpt-oss-120b",
    responseFormat = null,
    maxTokens = null,
    timeoutMs = 20000,
    maxRetries = 2,
  }
) {
  if (!env?.GROQ_API_KEY) {
    const err = new Error("Server AI key not configured.");
    err.status = 503;
    throw err;
  }

  const startedAt = Date.now();
  let lastErr = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const elapsed = Date.now() - startedAt;
    const remainingMs = Math.max(2000, timeoutMs - elapsed);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remainingMs);

    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.GROQ_API_KEY}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature,
          ...(maxTokens ? { max_completion_tokens: maxTokens } : {}),
          response_format: responseFormat || { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: typeof user === "string" ? user : JSON.stringify(user) },
          ],
        }),
      });

      if (res.status === 429 || (res.status >= 500 && res.status <= 504)) {
        const retryAfterHeader = Number(res.headers.get("Retry-After") || 0);
        const jitterBytes = new Uint8Array(1);
        crypto.getRandomValues(jitterBytes);
        const backoffMs =
          retryAfterHeader > 0
            ? Math.min(3500, retryAfterHeader * 1000)
            : Math.min(2500, 350 * 2 ** attempt + Math.round((jitterBytes[0] / 255) * 180));
        if (attempt < maxRetries && Date.now() - startedAt + backoffMs < timeoutMs - 1500) {
          await sleep(backoffMs);
          continue;
        }
        const err = new Error(
          res.status === 429
            ? "AI service is busy right now. Try again shortly."
            : "AI service request failed."
        );
        err.status = res.status === 429 ? 429 : 502;
        throw err;
      }

      if (!res.ok) {
        const err = new Error("AI service request failed.");
        err.status = 502;
        throw err;
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) {
        const err = new Error("Empty AI response.");
        err.status = 502;
        throw err;
      }

      return JSON.parse(stripJsonFences(content));
    } catch (err) {
      if (err.name === "AbortError") {
        const timeoutErr = new Error("AI request timed out. Try again.");
        timeoutErr.status = 504;
        throw timeoutErr;
      }
      lastErr = err;
      if (err.status && err.status < 500 && err.status !== 429) {
        throw err;
      }
      if (attempt >= maxRetries) {
        throw err;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr || new Error("AI request failed.");
}
