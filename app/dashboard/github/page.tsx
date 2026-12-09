import { getGithubRepositories } from "@/features/github/actions";
import GithubRepositoryList from "@/features/github/components/github-repository-list";

const GithubRepositoriesPage = async () => {
  const result = await getGithubRepositories();

  return (
    <div className="flex flex-col justify-start items-center min-h-screen mx-auto max-w-7xl px-4 py-10">
      <div className="w-full mb-6">
        <h1 className="text-xl font-bold text-[#e93f3f]">Open Github Repository</h1>
        <p className="text-sm text-muted-foreground">
          Select a repository to open it in the editor
        </p>
      </div>
      <GithubRepositoryList result={result} />
    </div>
  );
};

export default GithubRepositoriesPage;
