import test from "node:test";import assert from "node:assert/strict";import{errorFingerprint,isQuotaOrRateLimitError,nextErrorAttempt,retryDelayMs}from"./retry-policy.mjs";
test("same error fingerprint ignores changing request numbers",()=>assert.equal(errorFingerprint("Build failed request 12345"),errorFingerprint("Build failed request 67890")));
test("same error stops after three attempts",()=>{let h={};for(let i=1;i<=3;i++){const r=nextErrorAttempt(h,new Error("Syntax error line 12"));h=r.history;assert.equal(r.count,i);assert.equal(r.exhausted,i===3);}});
test("quota errors pause separately and honor provider retry hints",()=>{assert.equal(isQuotaOrRateLimitError(new Error("429 RESOURCE_EXHAUSTED")),true);assert.equal(retryDelayMs(new Error("429 retry in 2 minutes")),120000);});
test("unknown quota reset uses a bounded poll backoff",()=>{assert.equal(retryDelayMs(new Error("429 rate limit"),0),15*60*1000);assert.equal(retryDelayMs(new Error("429 rate limit"),20),6*60*60*1000);});
test("ordinary errors are not quota retries",()=>{assert.equal(isQuotaOrRateLimitError(new Error("invalid API key")),false);assert.equal(retryDelayMs(new Error("syntax error")),undefined);});
