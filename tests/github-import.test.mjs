import assert from "node:assert/strict";
import { test } from "node:test";
import "./helpers/load.mjs";

const {
  buildTemplateFolder,
  detectTemplate,
  selectRepositoryFiles,
  splitFileName,
  MAX_IMPORT_FILES,
} = await import("@/features/github/libs/repository-tree");
const { transformToWebContainerFormat } = await import("@/features/webContainers/hooks/transformer");
const { findFilePath, updateFileContentAtPath } = await import("@/features/playground/libs");

const blob = (path, size = 10) => ({ path, mode: "100644", type: "blob", sha: `sha-${path}`, size });

test("splitFileName matches how the editor rebuilds names", () => {
  assert.deepEqual(splitFileName("index.test.ts"), { filename: "index.test", fileExtension: "ts" });
  assert.deepEqual(splitFileName(".gitignore"), { filename: "", fileExtension: "gitignore" });
  assert.equal(splitFileName("LICENSE"), null);
  assert.equal(splitFileName("weird."), null);
});

test("selectRepositoryFiles skips ignored, secret, binary and unsupported files", () => {
  const result = selectRepositoryFiles([
    blob("package.json"),
    blob("src/index.ts"),
    { path: "src", mode: "040000", type: "tree", sha: "t" },
    blob("node_modules/x/index.js"),
    blob("package-lock.json"),
    blob(".env"),
    blob(".env.example"),
    blob("public/logo.png"),
    blob("LICENSE"),
    blob("big.json", 2 * 1024 * 1024),
    { path: "link.js", mode: "120000", type: "blob", sha: "l", size: 5 },
    { path: "vendor/lib", mode: "160000", type: "commit", sha: "c" },
  ]);
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.files.map((f) => f.path),
    ["package.json", "src/index.ts", ".env.example"]
  );
  assert.equal(result.skipped, 6);
});

test("selectRepositoryFiles refuses repositories over the limits", () => {
  const many = Array.from({ length: MAX_IMPORT_FILES + 1 }, (_, i) => blob(`f${i}.js`));
  assert.equal(selectRepositoryFiles(many).ok, false);
  assert.equal(selectRepositoryFiles([blob("LICENSE")]).ok, false);
  assert.equal(selectRepositoryFiles([blob("a.js", 900_000), ...Array.from({ length: 6 }, (_, i) => blob(`b${i}.js`, 900_000))]).ok, false);
});

test("buildTemplateFolder keeps nested folders and full paths", () => {
  const tree = buildTemplateFolder("repo", [
    { path: "src/components/App.tsx", content: "app" },
    { path: "package.json", content: "{}" },
    { path: "src/index.ts", content: "index" },
    { path: ".gitignore", content: "node_modules" },
  ]);

  assert.equal(tree.folderName, "repo");
  const appFile = tree.items
    .find((i) => i.folderName === "src")
    .items.find((i) => i.folderName === "components").items[0];
  assert.equal(findFilePath(appFile, tree), "src/components/App.tsx");

  // The preview mounts the same paths
  const fs = transformToWebContainerFormat(tree);
  assert.equal(fs["package.json"].file.contents, "{}");
  assert.equal(fs[".gitignore"].file.contents, "node_modules");
  assert.equal(fs.src.directory["index.ts"].file.contents, "index");
  assert.equal(fs.src.directory.components.directory["App.tsx"].file.contents, "app");

  // Saving a file finds it by its full path
  const updated = updateFileContentAtPath(tree, "src/components/App.tsx", "changed");
  assert.equal(
    transformToWebContainerFormat(updated).src.directory.components.directory["App.tsx"].file.contents,
    "changed"
  );
});

test("detectTemplate picks the closest template from package.json", () => {
  assert.equal(detectTemplate(JSON.stringify({ dependencies: { next: "1", react: "1" } })), "NEXTJS");
  assert.equal(detectTemplate(JSON.stringify({ dependencies: { express: "1" } })), "EXPRESS");
  assert.equal(detectTemplate(JSON.stringify({ devDependencies: { vue: "1" } })), "VUE");
  assert.equal(detectTemplate("not json"), "REACT");
  assert.equal(detectTemplate(undefined), "REACT");
});
