import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import "./helpers/load.mjs";

// Stand-in for React: one component's state that updates outside a render.
// Each updater runs twice, as React's development Strict Mode does, and the
// two runs must agree: an updater has to be pure.
let state;
globalThis.__fakes = {
  react: {
    useState: () => [
      state,
      (update) => {
        if (typeof update !== "function") return void (state = update);
        const first = update(state);
        const second = update(state);
        assert.deepEqual(second, first, "state updater is not pure");
        state = second;
      },
    ],
    useRef: (current) => ({ current }),
    useCallback: (fn) => fn,
  },
};

const { useAISuggestions } = await import("@/features/ai/hooks/useAISuggestion");

const editor = {
  getModel: () => ({ getValue: () => "const a = 1;" }),
  getPosition: () => ({ lineNumber: 1, column: 13 }),
};
const settle = () => new Promise((resolve) => setImmediate(resolve));

let requests; // one entry per fetch: { signal, respond, fail }
let timeouts; // the delay passed to each AbortSignal.timeout

// One render of a component that uses the hook, with fresh state
function Component() {
  state = { suggestion: null, isLoading: false, position: null, decoration: [], isEnabled: true };
  return useAISuggestions();
}

beforeEach(() => {
  requests = [];
  timeouts = [];
  globalThis.fetch = (url, options) =>
    new Promise((resolve, reject) => {
      const request = {
        signal: options.signal,
        respond: (body, status = 200) =>
          resolve({ ok: status < 400, status, json: async () => body }),
        fail: reject,
      };
      options.signal?.addEventListener("abort", () => reject(options.signal.reason));
      requests.push(request);
    });
  // Tests abort the request themselves instead of waiting 20 seconds
  AbortSignal.timeout = (ms) => {
    timeouts.push(ms);
    return new AbortController().signal;
  };
  console.log = console.warn = console.error = () => {};
});

test("only one suggestion request is sent at a time", async () => {
  const ai = Component();
  ai.fetchSuggestion("completion", editor);
  ai.fetchSuggestion("completion", editor);
  ai.fetchSuggestion("completion", editor);
  assert.equal(requests.length, 1);
  assert.equal(state.isLoading, true);

  requests[0].respond({ suggestion: " b = 2;" });
  await settle();
  assert.equal(state.isLoading, false);
  assert.equal(state.suggestion, "b = 2;");

  ai.fetchSuggestion("completion", editor);
  assert.equal(requests.length, 2);
});

test("a request still pending after 90 seconds is abandoned and the next one can go", async () => {
  const signals = [];
  AbortSignal.timeout = (ms) => {
    timeouts.push(ms);
    const controller = new AbortController();
    signals.push(controller);
    return controller.signal;
  };
  const ai = Component();
  ai.fetchSuggestion("completion", editor);
  assert.deepEqual(timeouts, [90000]);
  assert.equal(requests[0].signal, signals[0].signal);

  signals[0].abort(new DOMException("The operation timed out.", "TimeoutError"));
  await settle();
  assert.equal(state.isLoading, false);

  ai.fetchSuggestion("completion", editor);
  assert.equal(requests.length, 2);
});

for (const [name, finish] of [
  ["an error status", (request) => request.respond({ error: "model unavailable" }, 500)],
  ["a network failure", (request) => request.fail(new TypeError("Failed to fetch"))],
]) {
  test(`a request that ends with ${name} lets the next one go`, async () => {
    const ai = Component();
    ai.fetchSuggestion("completion", editor);
    finish(requests[0]);
    await settle();
    assert.equal(state.isLoading, false);
    ai.fetchSuggestion("completion", editor);
    assert.equal(requests.length, 2);
  });
}

test("no request is sent while suggestions are turned off", () => {
  const ai = Component();
  ai.toggleEnabled();
  assert.equal(state.isEnabled, false);
  ai.fetchSuggestion("completion", editor);
  assert.equal(requests.length, 0);

  ai.toggleEnabled();
  assert.equal(state.isEnabled, true);
  ai.fetchSuggestion("completion", editor);
  assert.equal(requests.length, 1);
});
