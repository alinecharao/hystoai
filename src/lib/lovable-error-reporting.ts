type LovableErrorOptions = {
  mechanism?: "manual" | "onerror" | "unhandledrejection" | "react_error_boundary";
  handled?: boolean;
  severity?: "error" | "warning" | "info";
};

type LovableEvents = {
  track?: (event: string, properties?: Record<string, unknown>) => string | null;
  captureException?: (
    error: unknown,
    context?: Record<string, unknown>,
    options?: LovableErrorOptions,
  ) => void;
};

declare global {
  interface Window {
    __lovableEvents?: LovableEvents;
    __lovableReportRuntimeError?: (payload: {
      message: string;
      stack?: string;
      filename?: string;
    }) => void;
  }
}

export function reportLovableError(error: unknown, context: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  // Never include exception text, stack, full URL or user-supplied context.
  const status = error instanceof Response ? error.status : undefined;
  const safe = new Error("Falha na interface Hysto" + (status ? ` (${status})` : ""));
  window.__lovableEvents?.captureException?.(
    safe,
    {
      source: "react_error_boundary",
      boundary:
        context["boundary"] === "tanstack_root_error_component"
          ? "tanstack_root_error_component"
          : "ui",
    },
    { mechanism: "react_error_boundary", handled: false, severity: "error" },
  );
  window.__lovableReportRuntimeError?.({ message: safe.message });
}
