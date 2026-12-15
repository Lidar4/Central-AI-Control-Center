import test from "node:test";
import assert from "node:assert/strict";
import { callModel, getProviderOrder, isRetryableProviderError } from "./provider.mjs";

test("Gemini remains the only provider unless fallback is explicitly enabled", () => {
  assert.deepEqual(getProviderOrder({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "o" }), ["gemini"]);
});
test("provider order is configurable and only includes configured keys", () => {
  assert.deepEqual(getProviderOrder({ AI_PRIMARY_PROVIDER: "openai", AI_PROVIDER_FALLBACK: "true", OPENAI_API_KEY: "o", GEMINI_API_KEY: "g" }), ["openai", "gemini"]);
  assert.deepEqual(getProviderOrder({ AI_PROVIDER_FALLBACK: "true", GEMINI_API_KEY: "g" }), ["gemini"]);
});
test("fallback is limited to temporary availability, quota and network failures", () => {
  assert.equal(isRetryableProviderError({ status: 503 }), true);
  assert.equal(isRetryableProviderError({ status: 429 }), true);
  assert.equal(isRetryableProviderError({ status: 401 }), false);
  assert.equal(isRetryableProviderError(new Error("invalid API key")), false);
});
test("Gemini temporary outage falls back to OpenAI only when explicitly enabled", async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.includes("generativelanguage.googleapis.com")) {
      return { ok: false, status: 503, headers: new Headers(), text: async () => "temporary high demand" };
    }
    return { ok: true, status: 200, headers: new Headers(), text: async () => JSON.stringify({ choices: [{ message: { content: "{\\"ok\\":true}" } }] }) };
  };
  const result = await callModel("test prompt", {
    GEMINI_API_KEY: "fake-gemini",
    OPENAI_API_KEY: "fake-openai",
    AI_PROVIDER_FALLBACK: "true",
  }, fakeFetch);
  assert.equal(result, "{\\"ok\\":true}");
  assert.equal(calls.length, 2);
  assert.ok(calls[0].includes("generativelanguage.googleapis.com"));
  assert.ok(calls[1].includes("api.openai.com"));
});
test("invalid Gemini credentials do not silently spend on fallback", async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return { ok: false, status: 401, headers: new Headers(), text: async () => "invalid key" };
  };
  await assert.rejects(() => callModel("test", {
    GEMINI_API_KEY: "bad", OPENAI_API_KEY: "fake-openai", AI_PROVIDER_FALLBACK: "true",
  }, fakeFetch), /Gemini HTTP 401/);
  assert.equal(calls, 1);
});
