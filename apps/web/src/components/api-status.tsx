import { useEffect, useState } from "react";
import { api } from "@/api";
import { cn } from "@/lib/utils";
import { t } from "@/strings";

type Health = { state: "loading" } | { state: "ok" } | { state: "error"; detail: string };

/** Small indicator of the typed /api/health call (Eden Treaty). */
export function ApiStatus({ className }: { className?: string }) {
  const [health, setHealth] = useState<Health>({ state: "loading" });

  useEffect(() => {
    api.health.get().then(({ data, error }) => {
      if (data?.status === "ok" && data.db === "ok") setHealth({ state: "ok" });
      else setHealth({ state: "error", detail: error ? String(error.status) : t.common.apiUnexpected });
    });
  }, []);

  return (
    <p role="status" className={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}>
      <span
        aria-hidden
        className={cn(
          "size-2 rounded-full bg-muted-foreground",
          health.state === "ok" && "bg-success",
          health.state === "error" && "bg-destructive",
        )}
      />
      {health.state === "loading" && t.common.loading}
      {health.state === "ok" && t.common.apiOk}
      {health.state === "error" && `${t.common.apiError} (${health.detail})`}
    </p>
  );
}
