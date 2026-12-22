import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BookOpen, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, Sparkles } from "lucide-react";
import { EditorialNotice } from "@/components/editorial-feedback";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";

// Connection failures are different from invalid credentials: don't suggest resetting a password.
function describeAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (
    /failed to fetch|networkerror|network request failed|fetch failed|load failed|ERR_NAME_NOT_RESOLVED/i.test(
      message,
    )
  ) {
    return "Não foi possível alcançar o servidor de autenticação. Verifique se o Preview está conectado ao Supabase, se o endereço do backend está acessível e tente recarregar a página. Seu e-mail ou senha não foram identificados como incorretos.";
  }
  return message || "Não foi possível concluir a autenticação.";
}

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Hysto" },
      { name: "description", content: "Entre para conversar com seus personagens de IA." },
      { property: "og:title", content: "Entrar — Hysto" },
      { property: "og:description", content: "Entre para conversar com seus personagens de IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [confirmation, setConfirmation] = useState(false);

  useEffect(() => {
    let active = true;
    const checkUser = async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (active && !error && data.user) navigate({ to: "/dashboard", replace: true });
      } catch (error) {
        console.warn("hysto_auth_session_check_failed");
      }
    };
    void checkUser();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        // Schedule outside the auth callback to avoid locking Supabase auth.
        setTimeout(() => {
          if (active) void checkUser();
        }, 0);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    setConfirmation(false);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setMsg(describeAuthError(error));
          return;
        }
        const { data: verified, error: verifyError } = await supabase.auth.getUser();
        if (verifyError || !verified.user) {
          setMsg(
            verifyError
              ? describeAuthError(verifyError)
              : "Login realizado, mas não foi possível validar a sessão. Atualize a página e tente novamente.",
          );
          return;
        }
        await navigate({ to: "/dashboard", replace: true });
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) setMsg(describeAuthError(error));
        else if (!data.session) {
          setConfirmation(true);
          setMsg("Confira seu e-mail para confirmar a conta.");
        } else await navigate({ to: "/dashboard", replace: true });
      }
    } catch (error) {
      console.warn("hysto_auth_request_failed");
      setMsg(describeAuthError(error));
    } finally {
      // Network failures and provider exceptions must never leave login locked.
      setBusy(false);
    }
  }

  async function google() {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    setConfirmation(false);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: `${window.location.origin}/auth`,
      });
      if (result.error) setMsg(describeAuthError(result.error));
    } catch (error) {
      console.warn("hysto_google_auth_failed");
      setMsg(describeAuthError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="editorial-auth grid min-h-dvh items-center px-4 py-8 sm:px-8 lg:grid-cols-[1fr_minmax(26rem,32rem)] lg:gap-12 lg:px-[7vw]">
      <div className="mx-auto flex max-w-lg flex-col items-center text-center lg:items-start lg:text-left">
        <span className="relative text-primary">
          <BookOpen className="size-12 lg:size-16" strokeWidth={1.25} aria-hidden="true" />
          <Sparkles className="absolute -right-4 -top-2 size-6" aria-hidden="true" />
        </span>
        <div className="mt-2 font-display text-5xl tracking-tight sm:text-6xl lg:text-7xl">
          Hysto<span className="text-primary">AI</span>
        </div>
        <div aria-hidden="true" className="editorial-dossier-rule justify-center lg:justify-start">
          ✦
        </div>
      </div>

      <section className="editorial-frame mx-auto w-full max-w-md bg-background/95 p-6 shadow-2xl sm:p-9">
        <h1 className="font-display text-3xl sm:text-4xl">
          {mode === "in" ? "Entre na sua história" : "Crie sua conta"}
        </h1>
        <p className="mb-6 mt-2 text-sm text-muted-foreground">
          {mode === "in"
            ? "Acesse suas conversas e personagens."
            : "Comece a criar seus personagens e narrativas."}
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void google()}
          className="flex min-h-12 w-full items-center justify-center gap-3 rounded-lg border border-input bg-card px-3 text-sm font-medium hover:border-primary disabled:opacity-50"
        >
          <span
            aria-hidden="true"
            className="grid size-6 place-items-center rounded-full bg-foreground font-bold text-background"
          >
            G
          </span>
          Continuar com Google
        </button>
        <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" /> ou <span className="h-px flex-1 bg-border" />
        </div>
        <form onSubmit={submit} className="space-y-4">
          <label className="block space-y-2 text-sm font-medium">
            E-mail
            <span className="relative block">
              <Mail
                className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="seu@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="editorial-field min-h-12 pl-10"
              />
            </span>
          </label>
          <div className="space-y-2 text-sm font-medium">
            <label htmlFor="auth-password">Senha</label>
            <span className="relative block">
              <LockKeyhole
                className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete={mode === "in" ? "current-password" : "new-password"}
                placeholder="Sua senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="editorial-field min-h-12 pl-10 pr-12"
              />
              <button
                type="button"
                className="absolute inset-y-0 right-1 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </span>
          </div>
          {msg && (
            <EditorialNotice tone={confirmation ? "success" : "error"}>{msg}</EditorialNotice>
          )}
          <button
            disabled={busy}
            className="editorial-action flex min-h-12 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-50"
          >
            {busy && (
              <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
            )}
            {busy ? "Aguarde…" : mode === "in" ? "Entrar" : "Criar conta"}
          </button>
        </form>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setMode(mode === "in" ? "up" : "in");
            setMsg(null);
            setConfirmation(false);
            setShowPassword(false);
          }}
          className="mt-5 w-full text-center text-sm text-primary hover:underline disabled:opacity-50"
        >
          {mode === "in" ? "Não tem conta? Criar agora" : "Já tem conta? Entrar"}
        </button>
      </section>
    </main>
  );
}
