import type { ErrorComponentProps } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { BookOpen, AlertCircle } from "lucide-react";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { isStaleModuleImportFailure } from "../lib/stale-module-recovery";

function NotFoundComponent() {
  return (
    <div className="editorial-auth flex min-h-dvh items-center justify-center px-4">
      <div className="editorial-frame w-full max-w-md bg-background/95 p-7 text-center sm:p-9">
        <BookOpen className="mx-auto mb-4 size-10 text-primary" aria-hidden="true" />
        <h1 className="font-display text-6xl text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          A página que você procura não existe ou foi movida.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="editorial-action inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error("hysto_ui_error");
  const router = useRouter();
  const staleModule = isStaleModuleImportFailure(error);
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="editorial-auth flex min-h-dvh items-center justify-center px-4">
      <div className="editorial-frame w-full max-w-md bg-background/95 p-7 text-center sm:p-9">
        <AlertCircle className="mx-auto mb-4 size-9 text-primary" aria-hidden="true" />
        <h1 className="font-display text-2xl text-foreground">
          {staleModule ? "O chat precisa ser atualizado" : "Não foi possível carregar esta página"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {staleModule
            ? "O Preview recebeu uma nova versão enquanto a conversa estava aberta. Atualize a página para carregar os arquivos mais recentes. Suas mensagens salvas permanecem no histórico."
            : "Ocorreu um erro ao carregar a página. Você pode tentar novamente ou voltar ao início."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              if (staleModule) {
                window.location.reload();
                return;
              }
              router.invalidate();
              reset();
            }}
            className="editorial-action inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium"
          >
            {staleModule ? "Atualizar aplicativo" : "Tentar novamente"}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Voltar ao início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no",
      },
      { title: "Hysto" },
      { name: "description", content: "Chat com personagens de IA" },
      { name: "theme-color", content: "#0b1722" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black" },
      { name: "apple-mobile-web-app-title", content: "Hysto" },
      { name: "format-detection", content: "telephone=no" },
      { name: "author", content: "Hysto" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "apple-touch-icon", href: "/favicon.ico" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;1,9..144,500&family=Manrope:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className="dark h-full">
      <head>
        <HeadContent />
      </head>
      <body className="h-full overscroll-none">
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
