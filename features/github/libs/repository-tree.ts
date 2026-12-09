import type { TemplateFile, TemplateFolder } from "@/features/playground/libs/path-to-json";

/** Limits keep an imported project within what one playground document can hold. */
export const MAX_IMPORT_FILES = 500;
export const MAX_IMPORT_FILE_SIZE = 1024 * 1024; // 1 MB, as for templates
export const MAX_IMPORT_TOTAL_SIZE = 5 * 1024 * 1024; // 5 MB

// Same folders and files the template scanner leaves out, plus build output
const IGNORED_FOLDERS = new Set([
  "node_modules",
  ".git",
  ".vscode",
  ".idea",
  "dist",
  "build",
  "coverage",
  ".next",
]);

const IGNORED_FILES = new Set([
  "package-lock.json",
  "yarn.lock",
  ".DS_Store",
  "thumbs.db",
  ".npmrc",
  ".yarnrc",
]);

// Files the editor cannot show as text
const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "avif", "ico", "bmp", "tiff", "psd",
  "pdf", "zip", "gz", "tgz", "tar", "rar", "7z", "jar", "exe", "dll", "so",
  "dylib", "wasm", "woff", "woff2", "ttf", "otf", "eot", "mp3", "mp4", "wav",
  "ogg", "webm", "mov", "avi", "class", "pyc", "bin", "dat", "db", "sqlite",
]);

/** An entry of GitHub's git tree API response. */
export interface GithubTreeEntry {
  path: string;
  mode: string;
  type: "blob" | "tree" | "commit";
  sha: string;
  size?: number;
}

export interface RepositoryFileToFetch {
  path: string;
  sha: string;
}

export type RepositoryFileSelection =
  | { ok: true; files: RepositoryFileToFetch[]; skipped: number }
  | { ok: false; error: string };

/**
 * Splits a file name the way the explorer and WebContainer rebuild it
 * (`filename + "." + fileExtension`). Returns null for names without a dot,
 * which the playground file tree cannot represent.
 */
export function splitFileName(
  name: string
): Pick<TemplateFile, "filename" | "fileExtension"> | null {
  const lastDot = name.lastIndexOf(".");
  if (lastDot === -1 || lastDot === name.length - 1) return null;
  return {
    filename: name.slice(0, lastDot),
    fileExtension: name.slice(lastDot + 1),
  };
}

function isSecretEnvFile(name: string): boolean {
  if (name !== ".env" && !name.startsWith(".env.")) return false;
  return ![".env.example", ".env.sample", ".env.template"].includes(name);
}

/** Whether a repository file belongs in the playground. */
export function shouldImportPath(filePath: string): boolean {
  const segments = filePath.split("/");
  const name = segments[segments.length - 1];

  if (segments.slice(0, -1).some((folder) => IGNORED_FOLDERS.has(folder))) return false;
  if (IGNORED_FILES.has(name) || isSecretEnvFile(name)) return false;

  const parts = splitFileName(name);
  if (!parts) return false;
  return !BINARY_EXTENSIONS.has(parts.fileExtension.toLowerCase());
}

/** Picks the files to download from a repository tree, within the import limits. */
export function selectRepositoryFiles(entries: GithubTreeEntry[]): RepositoryFileSelection {
  const files: RepositoryFileToFetch[] = [];
  let skipped = 0;
  let totalSize = 0;

  for (const entry of entries) {
    // Folders are rebuilt from file paths; submodules and symlinks are not files
    if (entry.type !== "blob" || entry.mode === "120000") continue;

    const size = entry.size ?? 0;
    if (!shouldImportPath(entry.path) || size > MAX_IMPORT_FILE_SIZE) {
      skipped++;
      continue;
    }

    files.push({ path: entry.path, sha: entry.sha });
    totalSize += size;
  }

  if (files.length === 0) {
    return { ok: false, error: "This repository has no text files that can be opened in the editor." };
  }
  if (files.length > MAX_IMPORT_FILES) {
    return {
      ok: false,
      error: `This repository has ${files.length} files; at most ${MAX_IMPORT_FILES} can be opened.`,
    };
  }
  if (totalSize > MAX_IMPORT_TOTAL_SIZE) {
    return { ok: false, error: "This repository is too large to open in the editor (over 5 MB of files)." };
  }

  return { ok: true, files, skipped };
}

/** Builds the playground's nested file tree from flat repository paths. */
export function buildTemplateFolder(
  rootName: string,
  files: { path: string; content: string }[]
): TemplateFolder {
  const root: TemplateFolder = { folderName: rootName, items: [] };

  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  for (const file of sorted) {
    const segments = file.path.split("/");
    const name = segments.pop()!;
    const parts = splitFileName(name);
    if (!parts) continue;

    let folder = root;
    for (const segment of segments) {
      let child = folder.items.find(
        (item): item is TemplateFolder => "folderName" in item && item.folderName === segment
      );
      if (!child) {
        child = { folderName: segment, items: [] };
        folder.items.push(child);
      }
      folder = child;
    }

    folder.items.push({ ...parts, content: file.content });
  }

  return root;
}

type TemplateKind = "REACT" | "NEXTJS" | "EXPRESS" | "VUE" | "HONO" | "ANGULAR";

/**
 * Picks the closest playground template from the root package.json. It only
 * sets the project's icon on the dashboard: the files come from the repository.
 */
export function detectTemplate(packageJson: string | undefined): TemplateKind {
  if (!packageJson) return "REACT";
  try {
    const pkg = JSON.parse(packageJson);
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (deps.next) return "NEXTJS";
    if (deps["@angular/core"]) return "ANGULAR";
    if (deps.vue) return "VUE";
    if (deps.hono) return "HONO";
    if (deps.express) return "EXPRESS";
  } catch {
    // An invalid package.json falls through to the default
  }
  return "REACT";
}
