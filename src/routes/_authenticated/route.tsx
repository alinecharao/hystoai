import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { LayoutDashboard, Users, UserRound, CircleUserRound } from "lucide-react";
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
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/characters", label: "Personagens", icon: Users },
    { to: "/personas", label: "Persona", icon: UserRound },
    { to: "/profile", label: "Perfil", icon: CircleUserRound },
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
  return (
    <div
      key={user.id}
      className={`flex h-[100dvh] flex-col ${isChat ? "pt-[env(safe-area-inset-top)]" : "pt-[max(env(safe-area-inset-top),48px)]"} sm:pt-0`}
    >
      <header
        className={`${isChat ? "hidden sm:flex" : "flex"} shrink-0 items-center justify-between border-b border-border px-5 py-3`}
      >
        <Link to="/dashboard" className="font-display text-xl italic text-primary">
          Hysto
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <span className="hidden text-muted-foreground sm:inline">{user.email}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={signOut}
            className="text-muted-foreground"
          >
            Sair
          </Button>
        </div>
      </header>
      <nav
        aria-label="Menu principal"
        className={`${isChat ? "hidden sm:flex" : "flex"} shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-3 py-2 sm:px-5 [scrollbar-width:none]`}
      >
        {links.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${pathname === to || (to === "/characters" && pathname.startsWith("/characters")) ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        ))}
      </nav>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {!desktop && (
            <div className="shrink-0 px-2 pb-1 pt-1.5 md:hidden">
              <ChatRail userId={user.id} horizontal />
            </div>
          )}
          <div className="min-h-0 flex-1">
            <Outlet />
          </div>
        </div>
        {desktop && (
          <aside
            className="hidden min-h-0 shrink-0 py-2 pl-1 pr-2 md:block"
            aria-label="Navegação global de conversas"
          >
            <ChatRail userId={user.id} />
          </aside>
        )}
      </div>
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
