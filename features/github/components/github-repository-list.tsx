"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Lock } from "lucide-react";
import { FaGithub } from "react-icons/fa";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  connectGithubAccount,
  importGithubRepository,
  type GithubRepositoriesResult,
} from "@/features/github/actions";

const GithubRepositoryList = ({ result }: { result: GithubRepositoriesResult }) => {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [openingRepo, setOpeningRepo] = useState<string | null>(null);

  if (result.status === "not-connected") {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
        <FaGithub className="h-12 w-12" />
        <p className="text-muted-foreground">
          Sign in with GitHub to see your repositories.
        </p>
        <form action={connectGithubAccount}>
          <Button type="submit" variant="outline">
            <FaGithub className="mr-2 h-4 w-4" />
            Connect GitHub
          </Button>
        </form>
      </div>
    );
  }

  if (result.status === "error") {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
        <AlertCircle className="h-12 w-12 text-red-500" />
        <p className="text-muted-foreground">{result.message}</p>
        <Button variant="outline" onClick={() => router.refresh()}>
          Try Again
        </Button>
      </div>
    );
  }

  if (result.repositories.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <h2 className="text-xl font-semibold text-gray-500">No repositories found</h2>
        <p className="text-gray-400">Your GitHub account has no repositories to open.</p>
      </div>
    );
  }

  const search = query.trim().toLowerCase();
  const repositories = search
    ? result.repositories.filter((repo) => repo.fullName.toLowerCase().includes(search))
    : result.repositories;

  const handleOpen = async (fullName: string) => {
    if (openingRepo) return;
    setOpeningRepo(fullName);
    try {
      const res = await importGithubRepository(fullName);
      if (!res.success) {
        toast.error(res.error);
        setOpeningRepo(null);
        return;
      }
      toast.success(
        res.skipped > 0
          ? `Repository opened (${res.skipped} binary or unsupported file(s) skipped)`
          : "Repository opened"
      );
      router.push(`/playground/${res.id}`);
    } catch (error) {
      console.error("Failed to open repository:", error);
      toast.error("Failed to open repository");
      setOpeningRepo(null);
    }
  };

  return (
    <div className="flex flex-col gap-4 w-full">
      <Input
        placeholder="Search repositories"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {repositories.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">No repositories match your search.</p>
      ) : (
        <ul className="flex flex-col divide-y border rounded-lg">
          {repositories.map((repo) => (
            <li key={repo.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="flex min-w-0 flex-col">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium">{repo.fullName}</span>
                  {repo.isPrivate && (
                    <Badge variant="outline">
                      <Lock className="h-3 w-3" /> Private
                    </Badge>
                  )}
                </div>
                {repo.description && (
                  <p className="truncate text-sm text-muted-foreground">{repo.description}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  {repo.language ? `${repo.language} • ` : ""}
                  Updated {new Date(repo.updatedAt).toLocaleDateString()}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={openingRepo !== null}
                onClick={() => handleOpen(repo.fullName)}
              >
                {openingRepo === repo.fullName ? <Spinner /> : "Open"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default GithubRepositoryList;
