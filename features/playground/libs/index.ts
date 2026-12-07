import { TemplateFile, TemplateFolder } from "./path-to-json";

const fileName = (file: TemplateFile) =>
  file.filename + (file.fileExtension ? "." + file.fileExtension : "");

function searchFilePath(
  folder: TemplateFolder,
  isMatch: (item: TemplateFile) => boolean,
  pathSoFar: string[] = []
): string | null {
  for (const item of folder.items) {
    if ("folderName" in item) {
      const res = searchFilePath(item, isMatch, [...pathSoFar, item.folderName]);
      if (res) return res;
    } else if (isMatch(item)) {
      return [...pathSoFar, fileName(item)].join("/");
    }
  }
  return null;
}

export function findFilePath(
  file: TemplateFile,
  folder: TemplateFolder
): string | null {
  // Prefer the exact node: other folders may hold a file with the same name
  return (
    searchFilePath(folder, (item) => item === file) ??
    searchFilePath(
      folder,
      (item) =>
        item.filename === file.filename &&
        item.fileExtension === file.fileExtension
    )
  );
}

/** Returns a copy of the tree with new content for the one file at filePath. */
export function updateFileContentAtPath(
  folder: TemplateFolder,
  filePath: string,
  content: string,
  parentPath = ""
): TemplateFolder {
  return {
    ...folder,
    items: folder.items.map((item) => {
      const name = "folderName" in item ? item.folderName : fileName(item);
      const itemPath = parentPath ? `${parentPath}/${name}` : name;
      if ("folderName" in item) {
        return updateFileContentAtPath(item, filePath, content, itemPath);
      }
      return itemPath === filePath ? { ...item, content } : item;
    }),
  };
}

/** Runs async tasks one after another, in the order they were added. */
export function createTaskQueue() {
  let tail: Promise<unknown> = Promise.resolve();

  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = tail.then(task);
    // A failed task must not block the tasks queued after it
    tail = result.catch(() => undefined);
    return result;
  };
}

interface SavableOpenFile {
  id: string;
  content: string;
  originalContent: string;
  hasUnsavedChanges: boolean;
}

/** Records what was saved without discarding anything typed since. */
export function markFileSaved<T extends SavableOpenFile>(
  openFiles: T[],
  fileId: string,
  savedContent: string
): T[] {
  return openFiles.map((file) =>
    file.id === fileId
      ? {
          ...file,
          originalContent: savedContent,
          hasUnsavedChanges: file.content !== savedContent,
        }
      : file
  );
}

/** Copies a saved file into the preview, if the preview has booted. */
export async function syncPreviewFile(
  instance: object | null,
  writeFile: (filePath: string, content: string) => Promise<void>,
  filePath: string,
  content: string
): Promise<void> {
  if (!instance) return;
  await writeFile(filePath, content);
}


export async function longPoll<T>(
  url: string,
  options: RequestInit,
  checkCondition: (response: T) => boolean,
  interval: number = 1000, // Poll every 1 second
  timeout: number = 10000 // Timeout after 10 seconds
): Promise<T> {
  const startTime = Date.now();

  while (true) {
    try {
      const response = await fetch(url, options);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: T = await response.json();

      // Check if the condition is met
      if (checkCondition(data)) {
        return data;
      }

      // Check if the timeout has been reached
      if (Date.now() - startTime >= timeout) {
        throw new Error("Long polling timed out");
      }

      // Wait for the specified interval before the next poll
      await new Promise((resolve) => setTimeout(resolve, interval));
    } catch (error) {
      console.error("Error during long polling:", error);
      throw error;
    }
  }
}

  // Helper function to generate unique file ID
/**
 * Generates a unique file ID based on file location in folder structure
 * @param file The template file
 * @param rootFolder The root template folder containing all files
 * @returns The file's full path, which is unique within the project
 */
export const generateFileId = (file: TemplateFile, rootFolder: TemplateFolder): string =>
  findFilePath(file, rootFolder) ?? fileName(file);