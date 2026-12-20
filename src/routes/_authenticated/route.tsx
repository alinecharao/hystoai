import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Home,
  BookOpen,
  Users,
  UserRound,
  Settings,
  CircleUserRound,
  Sparkles,
  LogOut,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ChatRail } from "@/components/chat-rail";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: Layout,
});

function Layout() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isChat = pathname.startsWith("/chat/") || pathname.startsWith("/stories/");
  const links = [
    { to: "/dashboard", label: "Início", mobile: "Início", icon: Home },
    { to: "/my-stories", label: "Minhas histórias", mobile: "Histórias", icon: BookOpen },
    { to: "/characters", label: "Personagens", mobile: "Personagens", icon: Users },
    { to: "/personas", label: "Personas", mobile: null, icon: UserRound },
    { to: "/profile", label: "Configurações", mobile: "Perfil", icon: Settings },
  ] as const;
  const { queryClient } = Route.useRouteContext();
  const desktop = useSyncExternalStore(subscribeDesktop, getDesktop, () => false);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (event === "SIGNED_IN" && session?.user.id !== user.id)) {
        setBlocked(true);
        // Do not call async Supabase methods inside the auth callback.
        void queryClient.cancelQueries();
        queryClient.clear();
        setTimeout(() => {
          if (active) void navigate({ to: "/auth", replace: true });
        }, 0);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [user.id, queryClient, navigate]);

  async function signOut() {
    setBlocked(true);
    await queryClient.cancelQueries();
    queryClient.clear();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      setBlocked(false);
      window.alert("Não foi possível encerrar a sessão. Tente novamente.");
      return;
    }
    void navigate({ to: "/auth", replace: true });
  }
  if (blocked)
    return (
      <main role="status" className="p-6">
        Encerrando a sessão…
      </main>
    );
  const active = (to: string) =>
    pathname === to ||
    pathname.startsWith(to + "/") ||
    (to === "/my-stories" && (isChat || pathname.startsWith("/library/"))) ||
    (!desktop && to === "/profile" && pathname.startsWith("/personas"));
  return (
    <div key={user.id} className="flex h-[100dvh] min-w-0 flex-col md:flex-row">
      <aside className="editorial-sidebar hidden w-56 shrink-0 flex-col border-r border-border md:flex xl:w-64">
        <Link
          to="/dashboard"
          className="mx-auto my-7 flex flex-col items-center gap-1 px-3 text-center"
          aria-label="HystoAI — Início"
        >
          <span className="relative text-primary">
            <BookOpen className="size-9" strokeWidth={1.25} />
            <Sparkles className="absolute -right-3 -top-2 size-5" />
          </span>
          <span className="font-display text-3xl tracking-tight">
            Hysto<span className="text-primary">AI</span>
          </span>
          <span aria-hidden="true" className="text-primary">
            ─ ✦ ─
          </span>
        </Link>
        <nav aria-label="Menu principal" className="flex flex-col gap-1.5 px-3">
          {links.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              aria-current={active(to) ? "page" : undefined}
              className={`flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors ${active(to) ? "editorial-action" : "border-transparent text-foreground/85 hover:border-border hover:bg-secondary"}`}
            >
              <Icon className="size-5 shrink-0" strokeWidth={1.65} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-border/80 p-4">
          <Link to="/profile" className="flex items-center gap-2 text-sm">
            <CircleUserRound className="size-8 shrink-0 text-primary" />
            <span className="min-w-0 truncate">{user.email || "Minha conta"}</span>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            onClick={signOut}
            className="mt-2 w-full justify-start text-muted-foreground"
          >
            <LogOut className="size-4" /> Sair
          </Button>
        </div>
      </aside>
      {!isChat && (
        <header className="bg-sidebar flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-[max(env(safe-area-inset-top),12px)] md:hidden">
          <Link
            to="/dashboard"
            aria-label="HystoAI — Início"
            className="flex items-center gap-2 font-display text-2xl"
          >
            <BookOpen className="size-6 text-primary" />{" "}
            <span>
              Hysto<span className="text-primary">AI</span>
            </span>
          </Link>
          {pathname === "/profile" && (
            <Button size="sm" variant="ghost" onClick={signOut}>
              <LogOut className="size-4" /> Sair
            </Button>
          )}
        </header>
      )}
      <div className="flex min-h-0 min-w-0 flex-1">
        <div
          className={`flex min-h-0 min-w-0 flex-1 flex-col ${isChat ? "pt-[env(safe-area-inset-top)] md:pt-0" : ""}`}
        >
          {isChat && !desktop && (
            <div className="shrink-0 px-2 py-1.5">
              <ChatRail userId={user.id} horizontal />
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Outlet />
          </div>
        </div>
        {isChat && desktop && (
          <aside
            className="min-h-0 shrink-0 py-2 pl-1 pr-2"
            aria-label="Navegação global de conversas"
          >
            <ChatRail userId={user.id} />
          </aside>
        )}
      </div>
      {!isChat && (
        <nav
          aria-label="Menu principal"
          className="flex shrink-0 items-center justify-around gap-1 border-t border-border bg-sidebar px-2 pt-2 pb-[max(env(safe-area-inset-bottom),8px)] md:hidden"
        >
          {links
            .filter((link) => link.mobile !== null)
            .map(({ to, mobile, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                aria-current={active(to) ? "page" : undefined}
                className={`flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md border px-1 text-[10px] ${active(to) ? "editorial-action" : "border-transparent text-muted-foreground"}`}
              >
                <Icon className="size-5" strokeWidth={1.65} />
                {mobile}
              </Link>
            ))}
        </nav>
      )}
    </div>
  );
}

const desktopMedia = "(min-width: 768px)";
const getDesktop = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia(desktopMedia).matches;
function subscribeDesktop(listener: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(desktopMedia);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
