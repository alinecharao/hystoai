import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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
        else if (!data.session) setMsg("Confira seu e-mail para confirmar a conta.");
        else await navigate({ to: "/dashboard", replace: true });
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

  const field =
    "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary";

  return (
    <div className="flex min-h-screen items-center justify-center px-5">
      <div className="w-full max-w-sm">
        <h1 className="text-center font-display text-5xl italic text-primary">Hysto</h1>
        <p className="mb-8 mt-2 text-center text-sm text-muted-foreground">
          {mode === "in" ? "Entre para continuar suas conversas" : "Crie sua conta"}
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void google()}
          className="mb-4 w-full disabled:opacity-50 rounded-lg border border-border bg-card py-2.5 text-sm font-medium hover:border-primary"
        >
          Continuar com Google
        </button>
        <div className="mb-4 text-center text-xs text-muted-foreground">ou</div>
        <form onSubmit={submit} className="space-y-3">
          <input
            type="email"
            required
            placeholder="E-mail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Senha"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
          {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
          <button
            disabled={busy}
            className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {mode === "in" ? "Entrar" : "Criar conta"}
          </button>
        </form>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setMode(mode === "in" ? "up" : "in");
            setMsg(null);
          }}
          className="mt-4 disabled:opacity-50 w-full text-center text-sm text-muted-foreground hover:text-foreground"
        >
          {mode === "in" ? "Não tem conta? Criar agora" : "Já tem conta? Entrar"}
        </button>
      </div>
    </div>
  );
}
