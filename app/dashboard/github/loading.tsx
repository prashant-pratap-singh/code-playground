import { Spinner } from "@/components/ui/spinner";

const Loading = () => (
  <div className="flex flex-col items-center justify-center gap-3 min-h-screen text-muted-foreground">
    <Spinner className="size-6" />
    <p className="text-sm">Loading your repositories...</p>
  </div>
);

export default Loading;
