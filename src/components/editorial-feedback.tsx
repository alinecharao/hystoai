import { AlertCircle, CheckCircle2, Info, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

export function EditorialNotice({
  children,
  tone = "info",
  className = "",
}: {
  children: ReactNode;
  tone?: "info" | "error" | "success";
  className?: string;
}) {
  const Icon = tone === "error" ? AlertCircle : tone === "success" ? CheckCircle2 : Info;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`editorial-notice editorial-notice-${tone} ${className}`}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

export function EditorialLoading({ children = "Carregando…" }: { children?: ReactNode }) {
  return (
    <div role="status" className="editorial-loading">
      <LoaderCircle
        className="size-5 shrink-0 text-primary motion-safe:animate-spin"
        aria-hidden="true"
      />
      <span>{children}</span>
    </div>
  );
}
