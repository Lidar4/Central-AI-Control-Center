export function getProviderOrder(env = process.env) {
  const primary = env.AI_PRIMARY_PROVIDER === "openai" ? "openai" : "gemini";
  const fallbackEnabled = String(env.AI_PROVIDER_FALLBACK || "false").toLowerCase() === "true";
  const available = {
    gemini: Boolean(env.GEMINI_API_KEY),
    openai: Boolean(env.OPENAI_API_KEY),
  };
  const order = [];
  if (available[primary]) order.push(primary);
  if (fallbackEnabled) {
    const secondary = primary === "gemini" ? "openai" : "gemini";
    if (available[secondary]) order.push(secondary);
  }
  return order;
}

export function isRetryableProviderError(error) {
  const status = Number(error?.status || 0);
  if (status === 429 || status >= 500) return true;
  return /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|network error|socket hang up|temporarily unavailable/i
    .test(error instanceof Error ? error.message : String(error));
}

async function callGemini(prompt, env, fetchImpl) {
  const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(env.GEMINI_API_KEY);
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 12000 },
    }),
  });
  const raw = await response.text();
  if (!response.ok) {
    const error = new Error("Gemini HTTP " + response.status + ": " + raw.slice(0, 1000));
    error.status = response.status;
    error.retryAfter = response.headers.get("retry-after") || undefined;
    throw error;
  }
  const data = JSON.parse(raw);
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("");
  if (!text) throw new Error("Gemini returned no usable response.");
  return text;
}

async function callOpenAI(prompt, env, fetchImpl) {
  const response = await fetchImpl("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + env.OPENAI_API_KEY,
    },
    body: JSON.stringify({
      model: env.OPENAI_MODEL || "gpt-4.1-mini",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0.2,
      max_tokens: 12000,
    }),
  });
  const raw = await response.text();
  if (!response.ok) {
    const error = new Error("OpenAI HTTP " + response.status + ": " + raw.slice(0, 1000));
    error.status = response.status;
    error.retryAfter = response.headers.get("retry-after") || undefined;
    throw error;
  }
  const data = JSON.parse(raw);
  const text = data.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error("OpenAI returned no usable response.");
  return text;
}

export async function callModel(prompt, env = process.env, fetchImpl = fetch) {
  const providers = getProviderOrder(env);
  if (!providers.length) throw new Error("No AI provider is configured. Set GEMINI_API_KEY or OPENAI_API_KEY.");
  let lastError;
  for (let index = 0; index < providers.length; index += 1) {
    const provider = providers[index];
    try {
      return provider === "gemini"
        ? await callGemini(prompt, env, fetchImpl)
        : await callOpenAI(prompt, env, fetchImpl);
    } catch (error) {
      lastError = error;
      const hasFallback = index < providers.length - 1;
      if (!hasFallback || !isRetryableProviderError(error)) throw error;
      console.warn(provider + " provider unavailable; trying the explicitly enabled fallback provider.");
    }
  }
  throw lastError || new Error("All configured AI providers failed.");
}
