import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./helpers/load.mjs";

let log;
let inFlight;
let maxInFlight;
let results; // what each upcoming server save does: "ok", "null" or "throw"

globalThis.__fakes = {
  actions: {
    getPlaygroundById: async () => null,
    SaveUpdatedCode: async (id, data) => {
      const result = results.shift() ?? "ok";
      maxInFlight = Math.max(maxInFlight, ++inFlight);
      log.push(`start ${data.folderName}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push(`end ${data.folderName}`);
      inFlight--;
      if (result === "throw") throw new Error("network");
      return result === "null" ? null : { id };
    },
  },
};

const libs = await import("@/features/playground/libs");
const { usePlayground } = await import("@/features/playground/hooks/usePlayground");
const { useFileExplorer } = await import("@/features/playground/hooks/useFileExplorer");

// The real hook, rendered once to get hold of its saveTemplateData
function getSave() {
  let save;
  renderToStaticMarkup(
    createElement(() => {
      save = usePlayground("p1").saveTemplateData;
      return null;
    })
  );
  return save;
}

const tree = (folderName) => ({ folderName, items: [] });
const store = () => useFileExplorer.getState();

beforeEach(() => {
  log = [];
  inFlight = 0;
  maxInFlight = 0;
  results = [];
  console.error = () => {};
});

test("concurrent saves reach the server one at a time, in order", async () => {
  const save = getSave();
  await Promise.all([save(tree("a")), save(tree("b")), save(tree("c"))]);
  assert.equal(maxInFlight, 1);
  assert.deepEqual(log, ["start a", "end a", "start b", "end b", "start c", "end c"]);
});

for (const failure of ["null", "throw"]) {
  test(`a save that fails (${failure}) is reported and does not block later saves`, async () => {
    results = [failure];
    const save = getSave();
    const [first, second] = await Promise.allSettled([save(tree("a")), save(tree("b"))]);
    assert.equal(first.status, "rejected");
    assert.equal(second.status, "fulfilled");
    await save(tree("c"));
    assert.equal(log.at(-1), "end c");
  });
}

const openAndType = (...versions) => {
  const file = { filename: "index", fileExtension: "js", content: "v0" };
  useFileExplorer.setState({ templateData: { folderName: "Root", items: [file] }, openFiles: [] });
  store().openFile(file);
  for (const version of versions) store().updateFileContent("index.js", version);
};

test("text typed during a save is kept and stays marked unsaved", () => {
  openAndType("v1");
  const saved = store().openFiles[0].content;
  store().updateFileContent("index.js", "v2"); // typed while saving
  const [file] = libs.markFileSaved(store().openFiles, "index.js", saved);
  assert.equal(file.content, "v2");
  assert.equal(file.originalContent, "v1");
  assert.equal(file.hasUnsavedChanges, true);
});

test("a file unchanged since the save started is marked clean", () => {
  openAndType("v1");
  const [file] = libs.markFileSaved(store().openFiles, "index.js", "v1");
  assert.equal(file.originalContent, "v1");
  assert.equal(file.hasUnsavedChanges, false);
});

test("saving skips the preview until it has booted", async () => {
  const written = [];
  const write = async (path, content) => written.push([path, content]);
  await libs.syncPreviewFile(null, write, "index.js", "v1");
  assert.deepEqual(written, []);
  await libs.syncPreviewFile({}, write, "index.js", "v1");
  assert.deepEqual(written, [["index.js", "v1"]]);
});

test("a file can be added before the preview has booted", async () => {
  useFileExplorer.setState({ templateData: tree("Root"), openFiles: [] });
  const notBooted = async () => {
    throw new Error("WebContainer instance is not available");
  };
  const file = { filename: "new", fileExtension: "js", content: "" };
  await store().handleAddFile(file, "", notBooted, null, async () => {});
  assert.deepEqual(store().openFiles.map((f) => f.id), ["new.js"]);
});
