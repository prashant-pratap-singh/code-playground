import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import "./helpers/load.mjs";

const suggestionRoute = await import("@/app/api/code-suggestion/route");
const chatRoute = await import("@/app/api/chat/route");

// Stand-in for Ollama: records each call and answers only when told to
let calls;
beforeEach(() => {
  calls = [];
  globalThis.fetch = (url, options) =>
    new Promise((resolve, reject) => {
      calls.push({
        url,
        body: JSON.parse(options.body),
        signal: options.signal,
        respond: (body) => resolve({ ok: true, status: 200, json: async () => body }),
      });
      options.signal?.addEventListener("abort", () => reject(options.signal.reason));
    });
  console.error = () => {};
});

const settle = () => new Promise((resolve) => setImmediate(resolve));
const post = (url, body, signal) =>
  new Request(url, { method: "POST", body: JSON.stringify(body), signal });

test("a suggestion asks Ollama for at most 64 tokens, using its own option name", async () => {
  const pending = suggestionRoute.POST(
    post("http://localhost/api/code-suggestion", {
      fileContent: "const a = ",
      cursorLine: 0,
      cursorColumn: 10,
      suggestionType: "completion",
    })
  );
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.options.num_predict, 64);
  assert.equal("max_tokens" in calls[0].body.options, false);

  calls[0].respond({ response: "1;" });
  const res = await pending;
  assert.equal(res.status, 200);
  assert.equal((await res.json()).suggestion, "1;");
});

test("a suggestion the browser abandons stops the Ollama request", async () => {
  const browser = new AbortController();
  const pending = suggestionRoute.POST(
    post(
      "http://localhost/api/code-suggestion",
      { fileContent: "const a = ", cursorLine: 0, cursorColumn: 10, suggestionType: "completion" },
      browser.signal
    )
  );
  await settle();
  assert.equal(calls[0].signal.aborted, false);

  browser.abort();
  assert.equal(calls[0].signal.aborted, true);
  await pending; // the route still finishes, with its fallback text
});

test("chat sends only options Ollama supports, with at most 400 tokens", async () => {
  const pending = chatRoute.POST(post("http://localhost/api/chat", { message: "hi", history: [] }));
  await settle();
  assert.deepEqual(calls[0].body.options, {
    temperature: 0.7,
    top_p: 0.9,
    num_predict: 400,
    repeat_penalty: 1.1,
  });
  calls[0].respond({ response: "hello" });
  assert.equal((await (await pending).json()).response, "hello");
});

test("prompt enhancement sends no option Ollama ignores", async () => {
  const pending = chatRoute.POST(
    post("http://localhost/api/chat", { action: "enhance", prompt: "fix bug" })
  );
  await settle();
  assert.deepEqual(calls[0].body.options, { temperature: 0.3 });
  calls[0].respond({ response: "Fix the bug in detail" });
  assert.equal((await (await pending).json()).enhancedPrompt, "Fix the bug in detail");
});

test("chat waits 180 seconds for the model before giving up", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pending = chatRoute.POST(post("http://localhost/api/chat", { message: "hi", history: [] }));
  await settle();

  t.mock.timers.tick(179_999);
  assert.equal(calls[0].signal.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(calls[0].signal.aborted, true);

  const res = await pending;
  assert.equal(res.status, 500);
  assert.match((await res.json()).details, /took too long/);
});
