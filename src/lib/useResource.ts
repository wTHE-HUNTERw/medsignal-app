import { useCallback, useEffect, useState } from "react";
import { ApiError, read, type Credentials } from "./api";

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Ocurrió un error. Inténtalo de nuevo.";

export function useResource<T>(
  path: string | null,
  { token, caseToken }: Credentials = {},
  poll = 0,
) {
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>({ key: "" });
  const [revision, revise] = useState(0);
  const refresh = useCallback(() => revise((value) => value + 1), []);
  const key = JSON.stringify([path, token, caseToken]);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let inFlight = false;
    let stopped = false;
    async function load() {
      if (inFlight || !path || stopped) return;
      inFlight = true;
      try {
        const data = await read<T>(path, { token, caseToken }, controller.signal);
        if (!controller.signal.aborted) setResult({ key, data });
      } catch (error) {
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) stopped = true;
        if (!controller.signal.aborted)
          setResult((previous) => ({
            key,
            data: previous.key === key ? previous.data : undefined,
            error: messageOf(error),
          }));
      } finally {
        inFlight = false;
      }
    }
    void load();
    const interval = poll
      ? window.setInterval(() => {
          if (!document.hidden) void load();
        }, poll)
      : undefined;
    return () => {
      controller.abort();
      if (interval) window.clearInterval(interval);
    };
  }, [path, token, caseToken, key, revision, poll]);

  const current = result.key === key ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: Boolean(path) && !current,
    refresh,
  };
}
