"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Task, WorkspaceData } from "@/domain/model";
import type { TaskAction } from "@/domain/workflow";

function subscribeViewer(callback: () => void) {
  window.addEventListener("hp-viewer-change", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("hp-viewer-change", callback);
    window.removeEventListener("storage", callback);
  };
}
function viewerSnapshot() {
  return localStorage.getItem("hp-demo-user") || "alex";
}
export function useWorkspace() {
  const viewerId = useSyncExternalStore(
    subscribeViewer,
    viewerSnapshot,
    () => "alex",
  );
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshing, setRefreshing] = useState(true);
  const sequence = useRef(0);
  const api = useCallback(
    async <T>(path: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers);
      headers.set("x-demo-user", viewerId);
      if (options.body && !(options.body instanceof FormData))
        headers.set("Content-Type", "application/json");
      const response = await fetch(path, { ...options, headers });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
        };
        if (body.code === "PREVIEW_ACCESS_REQUIRED")
          window.location.replace("/access");
        throw new Error(body.error || `Request failed (${response.status})`);
      }
      return response.json() as Promise<T>;
    },
    [viewerId],
  );
  const refresh = useCallback(
    (signal?: AbortSignal) => {
      const request = ++sequence.current;
      return api<WorkspaceData>("/api/bootstrap", { signal })
        .then((result) => {
          if (request === sequence.current) {
            setData(result);
            setError("");
          }
        })
        .catch((failure: unknown) => {
          if (!signal?.aborted && request === sequence.current)
            setError(
              failure instanceof Error
                ? failure.message
                : "Could not refresh the workspace.",
            );
        })
        .finally(() => {
          if (request === sequence.current) setRefreshing(false);
        });
    },
    [api],
  );
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible")
        void refresh(controller.signal);
    }, 20000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [refresh]);
  const selectViewer = (id: string) => {
    sequence.current++;
    localStorage.setItem("hp-demo-user", id);
    setData(null);
    setNotice("");
    window.dispatchEvent(new Event("hp-viewer-change"));
  };
  const updateTask = useCallback(
    async (task: Task, action: TaskAction) => {
      const result = await api<Task>(
        `/api/tasks/${encodeURIComponent(task.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ ...action, version: task.version }),
        },
      );
      if (viewerSnapshot() !== viewerId) return result;
      // A refresh that began before this mutation must not restore old state.
      sequence.current++;
      setRefreshing(false);
      setData((current) =>
        current?.viewer.id === viewerId
          ? {
              ...current,
              tasks: current.tasks.map((item) =>
                item.id === result.id ? result : item,
              ),
            }
          : current,
      );
      setNotice("Task updated.");
      return result;
    },
    [api, viewerId],
  );
  return {
    data,
    viewerId,
    selectViewer,
    api,
    refresh,
    refreshing,
    error,
    setError,
    notice,
    setNotice,
    updateTask,
  };
}
