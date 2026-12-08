// Test loader: runs the project's TypeScript under `node --test` and swaps the
// database, session and framework modules for in-memory fakes.
import { existsSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const fakes = {
  "@/lib/db": "export const db = globalThis.__fakes.db;",
  "@/features/auth/actions": "export const currentUser = async () => globalThis.__fakes.user;",
  "next/cache": "export const revalidatePath = () => {};",
  sonner: "export const toast = { success() {}, error() {}, info() {} };",
};

const isFile = (p) => existsSync(p) && statSync(p).isFile();

registerHooks({
  resolve(specifier, context, next) {
    if (specifier in fakes) return { url: `fake:${specifier}`, shortCircuit: true };
    // Faked only for tests that supply it; the ownership tests load the real actions
    if (specifier === "@/features/playground/actions" && globalThis.__fakes?.actions)
      return { url: "fake:actions", shortCircuit: true };
    // Hooks whose work starts inside a state update need state that updates
    // outside a render; faked only for tests that supply it
    if (specifier === "react" && globalThis.__fakes?.react)
      return { url: "fake:react", shortCircuit: true };
    // Route handlers import this without the extension Node needs
    if (specifier === "next/server") return next("next/server.js", context);

    let base;
    if (specifier.startsWith("@/")) base = path.join(root, specifier.slice(2));
    else if (specifier.startsWith(".") && /\.tsx?$/.test(context.parentURL ?? ""))
      base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);

    if (base) {
      const found = ["", ".ts", ".tsx", "/index.ts"].map((s) => base + s).find(isFile);
      if (found) return { url: pathToFileURL(found).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "fake:actions")
      return {
        format: "module",
        source:
          "export const { getPlaygroundById, SaveUpdatedCode } = globalThis.__fakes.actions;",
        shortCircuit: true,
      };
    if (url === "fake:react")
      return {
        format: "module",
        source: "export const { useState, useRef, useCallback } = globalThis.__fakes.react;",
        shortCircuit: true,
      };
    if (url.startsWith("fake:"))
      return { format: "module", source: fakes[url.slice(5)], shortCircuit: true };
    if (/\.tsx?$/.test(url)) {
      const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      });
      return { format: "module", source: outputText, shortCircuit: true };
    }
    return next(url, context);
  },
});
