
import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { getPlaygroundById, SaveUpdatedCode } from '@/features/playground/actions';
import type { TemplateFolder } from '@/features/playground/libs/path-to-json';
import { createTaskQueue } from '@/features/playground/libs';

type PlaygroundData = NonNullable<
  Awaited<ReturnType<typeof getPlaygroundById>>
>;

interface UsePlaygroundReturn {
  playgroundData: PlaygroundData | null;
  templateData: TemplateFolder | null;
  isLoading: boolean;
  error: string | null;
  loadPlayground: () => Promise<void>;
  saveTemplateData: (data: TemplateFolder) => Promise<void>;
}

export const usePlayground = (id: string | undefined): UsePlaygroundReturn => {
  const isInvalidId = !id || id === "undefined";
  const [playgroundData, setPlaygroundData] = useState<PlaygroundData | null>(null);
  const [templateData, setTemplateData] = useState<TemplateFolder | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPlayground = useCallback(async () => {
    if (!id || id === "undefined") return;

    try {
      setIsLoading(true);
      setError(null);

      const data = await getPlaygroundById(id);
      setPlaygroundData(data ?? null);
      const rawContent = data?.templateFiles?.[0]?.content;
      if (typeof rawContent === "string") {
        const parsedContent = JSON.parse(rawContent);
        setTemplateData(parsedContent);
        toast.success("Playground loaded successfully");
        return;
      }

      // Load template from API if not in saved content
      const res = await fetch(`/api/template/${id}`);
      if (!res.ok) throw new Error(`Failed to load template: ${res.status}`);

      const templateRes = await res.json();
      if (templateRes.templateJson && Array.isArray(templateRes.templateJson)) {
        setTemplateData({
          folderName: "Root",
          items: templateRes.templateJson,
        });
      } else {
        setTemplateData(templateRes.templateJson || {
          folderName: "Root",
          items: [],
        });
      }

      toast.success("Template loaded successfully");
    } catch (error) {
      console.error("Error loading playground:", error);
      setError("Failed to load playground data");
      toast.error("Failed to load playground data");
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  // Every save rewrites the whole project, so saves are sent one at a time
  const [enqueueSave] = useState(createTaskQueue);

  const saveTemplateData = useCallback(async (data: TemplateFolder) => {
    if (!id || id === "undefined") {
      throw new Error("Cannot save playground without an ID");
    }

    try {
      await enqueueSave(async () => {
        // The action reports failure by returning null rather than throwing
        const saved = await SaveUpdatedCode(id, data);
        if (!saved) throw new Error("Playground was not saved");
      });
      setTemplateData(data);
      toast.success("Changes saved successfully");
    } catch (error) {
      console.error("Error saving template data:", error);
      toast.error("Failed to save changes");
      throw error;
    }
  }, [id, enqueueSave]);

 useEffect(() => {
  void Promise.resolve().then(loadPlayground);
}, [loadPlayground]);

  return {
    playgroundData: isInvalidId ? null : playgroundData,
    templateData: isInvalidId ? null : templateData,
    isLoading: isInvalidId ? false : isLoading,
    error: isInvalidId ? "Missing playground ID" : error,
    loadPlayground,
    saveTemplateData,
  };
};