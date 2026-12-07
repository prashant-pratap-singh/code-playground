import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import "./helpers/load.mjs";

globalThis.__fakes = {};
const libs = await import("@/features/playground/libs");
const { useFileExplorer } = await import("@/features/playground/hooks/useFileExplorer");

const file = (filename, content) => ({ filename, fileExtension: "tsx", content });
const folder = (folderName, items) => ({ folderName, items });
const save = async () => {};
const store = () => useFileExplorer.getState();

let tree, rootPage, aboutPage, about, app;

beforeEach(() => {
  rootPage = file("page", "home");
  aboutPage = file("page", "about");
  about = folder("about", [aboutPage]);
  app = folder("app", [rootPage, about]);
  tree = folder("Root", [app]);
  useFileExplorer.setState({ templateData: tree, openFiles: [], activeFileId: null, playgroundId: "" });
});

test("files with the same name open as separate tabs with their own content", () => {
  store().openFile(rootPage);
  store().openFile(aboutPage);
  assert.deepEqual(store().openFiles.map((f) => [f.id, f.content]), [
    ["app/page.tsx", "home"],
    ["app/about/page.tsx", "about"],
  ]);
});

test("saving a file leaves same-named files in other folders alone", () => {
  const next = libs.updateFileContentAtPath(tree, "app/about/page.tsx", "edited");
  assert.equal(next.items[0].items[1].items[0].content, "edited");
  assert.equal(next.items[0].items[0].content, "home");
  assert.equal(aboutPage.content, "about", "input tree is not mutated");
});

test("deleting one same-named file keeps the other tab open", async () => {
  store().openFile(rootPage);
  store().openFile(aboutPage);
  await store().handleDeleteFile(aboutPage, "app/about", save);
  assert.deepEqual(store().openFiles.map((f) => f.id), ["app/page.tsx"]);
});

test("renaming an open file keeps its tab pointing at the new path", async () => {
  store().openFile(aboutPage);
  await store().handleRenameFile(aboutPage, "team", "tsx", "app/about", save);
  assert.equal(store().openFiles[0].id, "app/about/team.tsx");
  assert.equal(store().activeFileId, "app/about/team.tsx");
});

test("renaming a folder moves the open tabs inside it", async () => {
  store().openFile(rootPage);
  store().openFile(aboutPage);
  await store().handleRenameFolder(about, "team", "app", save);
  assert.deepEqual(store().openFiles.map((f) => f.id), ["app/page.tsx", "app/team/page.tsx"]);
  assert.equal(store().activeFileId, "app/team/page.tsx");
});

test("deleting a folder closes only the tabs inside it", async () => {
  store().openFile(rootPage);
  store().openFile(aboutPage);
  await store().handleDeleteFolder(about, "app", save);
  assert.deepEqual(store().openFiles.map((f) => f.id), ["app/page.tsx"]);
});
