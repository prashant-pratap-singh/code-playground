"use server";

import { signIn } from "@/auth";
import { currentUser } from "@/features/auth/actions";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import {
  buildTemplateFolder,
  detectTemplate,
  selectRepositoryFiles,
  type GithubTreeEntry,
  type RepositoryFileToFetch,
} from "../libs/repository-tree";

export interface GithubRepository {
  id: number;
  name: string;
  fullName: string;
  description: string | null;
  isPrivate: boolean;
  language: string | null;
  defaultBranch: string;
  updatedAt: string;
}

export type GithubRepositoriesResult =
  | { status: "ok"; repositories: GithubRepository[] }
  | { status: "not-connected" }
  | { status: "error"; message: string };

const GITHUB_API = "https://api.github.com";
const MAX_REPOSITORY_PAGES = 5; // up to 500 repositories, most recently updated first
const DOWNLOAD_CONCURRENCY = 8;
const FULL_NAME_PATTERN = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

class GithubRequestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** The signed-in user's GitHub OAuth token. Stays on the server. */
async function getGithubToken(userId: string): Promise<string | null> {
  const account = await db.account.findFirst({
    where: { userId, provider: "github" },
    select: { accessToken: true },
  });
  return account?.accessToken ?? null;
}

async function githubRequest<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${GITHUB_API}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const rateLimited = res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0";
    throw new GithubRequestError(
      res.status,
      rateLimited ? "GitHub rate limit reached. Try again later." : `GitHub request failed (${res.status})`
    );
  }
  return res.json() as Promise<T>;
}

function describeGithubError(error: unknown, fallback: string): string {
  if (error instanceof GithubRequestError) {
    if (error.status === 401) return "GitHub rejected the saved access token. It may have been revoked.";
    if (error.status === 404) return "Repository not found, or your GitHub account cannot access it.";
    return error.message;
  }
  return fallback;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Starts the existing GitHub sign-in, returning to the repository list. */
export async function connectGithubAccount() {
  await signIn("github", { redirectTo: "/dashboard/github" });
}

/** Lists the repositories the signed-in user's GitHub account can see. */
export async function getGithubRepositories(): Promise<GithubRepositoriesResult> {
  const user = await currentUser();
  if (!user?.id) return { status: "error", message: "You must be signed in." };

  try {
    const token = await getGithubToken(user.id);
    if (!token) return { status: "not-connected" };

    type ApiRepository = {
      id: number;
      name: string;
      full_name: string;
      description: string | null;
      private: boolean;
      language: string | null;
      default_branch: string;
      updated_at: string;
    };

    const repositories: GithubRepository[] = [];
    for (let page = 1; page <= MAX_REPOSITORY_PAGES; page++) {
      const batch = await githubRequest<ApiRepository[]>(
        token,
        `/user/repos?sort=updated&per_page=100&page=${page}`
      );
      repositories.push(
        ...batch.map((repo) => ({
          id: repo.id,
          name: repo.name,
          fullName: repo.full_name,
          description: repo.description,
          isPrivate: repo.private,
          language: repo.language,
          defaultBranch: repo.default_branch,
          updatedAt: repo.updated_at,
        }))
      );
      if (batch.length < 100) break;
    }

    return { status: "ok", repositories };
  } catch (error) {
    console.error("Error listing GitHub repositories:", error instanceof Error ? error.message : error);
    return { status: "error", message: describeGithubError(error, "Could not load your GitHub repositories.") };
  }
}

/** Copies a repository's files into a new playground owned by the signed-in user. */
export async function importGithubRepository(
  fullName: string
): Promise<{ success: true; id: string; skipped: number } | { success: false; error: string }> {
  const user = await currentUser();
  if (!user?.id) return { success: false, error: "You must be signed in." };
  if (typeof fullName !== "string" || !FULL_NAME_PATTERN.test(fullName)) {
    return { success: false, error: "Invalid repository name." };
  }

  try {
    const token = await getGithubToken(user.id);
    if (!token) return { success: false, error: "Connect your GitHub account first." };

    const repo = await githubRequest<{ name: string; description: string | null; default_branch: string }>(
      token,
      `/repos/${fullName}`
    );

    let tree: { tree: GithubTreeEntry[]; truncated: boolean };
    try {
      tree = await githubRequest(
        token,
        `/repos/${fullName}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`
      );
    } catch (error) {
      // GitHub answers 409 for a repository with no commits
      if (error instanceof GithubRequestError && error.status === 409) {
        return { success: false, error: "This repository is empty." };
      }
      throw error;
    }
    if (tree.truncated) {
      return { success: false, error: "This repository is too large to open in the editor." };
    }

    const selection = selectRepositoryFiles(tree.tree);
    if (!selection.ok) return { success: false, error: selection.error };

    const downloaded = await mapWithConcurrency(
      selection.files,
      DOWNLOAD_CONCURRENCY,
      async (file: RepositoryFileToFetch) => {
        const blob = await githubRequest<{ content: string; encoding: string }>(
          token,
          `/repos/${fullName}/git/blobs/${file.sha}`
        );
        const content =
          blob.encoding === "base64"
            ? Buffer.from(blob.content, "base64").toString("utf8")
            : blob.content;
        // A NUL character means binary data the editor cannot show
        return content.includes("\u0000") ? null : { path: file.path, content };
      }
    );

    const files = downloaded.filter((file): file is { path: string; content: string } => file !== null);
    if (files.length === 0) {
      return { success: false, error: "This repository has no text files that can be opened in the editor." };
    }

    const templateData = buildTemplateFolder(repo.name, files);
    const packageJson = files.find((file) => file.path === "package.json")?.content;

    const playground = await db.playground.create({
      data: {
        title: repo.name,
        description: repo.description ?? `Imported from GitHub: ${fullName}`,
        template: detectTemplate(packageJson),
        userId: user.id,
        // Stored as the editor saves it, so the playground opens from these files
        templateFiles: { create: { content: JSON.stringify(templateData) } },
      },
    });

    revalidatePath("/dashboard");
    return {
      success: true,
      id: playground.id,
      skipped: selection.skipped + (downloaded.length - files.length),
    };
  } catch (error) {
    console.error("Error importing GitHub repository:", error instanceof Error ? error.message : error);
    return { success: false, error: describeGithubError(error, "Could not open this repository.") };
  }
}
