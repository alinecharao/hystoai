import { EditorialNotice } from "@/components/editorial-feedback";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CircleUserRound, Download, Upload, UserRound, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import {
  ACCOUNT_BACKUP_MAX_BYTES,
  parseAccountBackup,
  includeBrowserPreferences,
  restoreBrowserPreferences,
  downloadAccountBackup,
} from "@/lib/account-backup";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "Perfil — Hysto" },
      { name: "description", content: "Informações da sua conta Hysto." },
      { property: "og:title", content: "Perfil — Hysto" },
      { property: "og:description", content: "Informações da sua conta Hysto." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState<{
    backup: ReturnType<typeof parseAccountBackup>;
    requestId: string;
  } | null>(null);
  const restoreEnabled = import.meta.env["VITE_HYSTO_MULTI_STORIES"] === "true";
  async function exportBackup() {
    setBusy(true);
    setStatus("");
    try {
      const { data, error } = await supabase.rpc("export_account_text_backup");
      if (error || !data) throw new Error("Não foi possível exportar o backup.");
      const size = downloadAccountBackup(includeBrowserPreferences(data, user.id));
      setStatus(
        size > ACCOUNT_BACKUP_MAX_BYTES
          ? "Backup exportado. O arquivo excede o limite de 10 MB para restauração pela interface."
          : "Backup exportado. Guarde o arquivo em local seguro.",
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Falha ao exportar.");
    } finally {
      setBusy(false);
    }
  }
  async function selectFile(file: File) {
    setPending(null);
    setStatus("");
    if (file.size > ACCOUNT_BACKUP_MAX_BYTES) {
      setStatus("Arquivo excede o limite de 10 MB.");
      return;
    }
    try {
      setPending({
        backup: parseAccountBackup(JSON.parse(await file.text())),
        requestId: crypto.randomUUID(),
      });
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Arquivo inválido.");
    }
  }
  async function restoreBackup() {
    if (!pending || !restoreEnabled) return;
    setBusy(true);
    setStatus("");
    try {
      const { data, error } = await supabase.rpc("restore_account_text_backup", {
        p_backup: pending.backup as Json,
        p_request_id: pending.requestId,
      });
      if (error || !data)
        throw new Error("Não foi possível restaurar. Você pode repetir a mesma solicitação.");
      restoreBrowserPreferences(pending.backup, data, user.id);
      setPending(null);
      setStatus("Backup restaurado em novas cópias. Dados existentes preservados.");
      await qc.invalidateQueries();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Falha ao restaurar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="editorial-landscape min-h-full">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-7 sm:px-8 sm:py-10">
        <div>
          <h1 className="editorial-heading text-4xl sm:text-5xl">Perfil</h1>
          <p className="text-sm text-muted-foreground">Informações da sua conta Hysto.</p>
        </div>
        <Button asChild variant="outline" className="md:hidden">
          <Link to="/personas">
            <UserRound className="size-4" /> Minhas personas
          </Link>
        </Button>
        <section className="editorial-frame grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 bg-card p-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:p-6">
          <div className="grid size-16 shrink-0 place-items-center rounded-full border border-primary/40 bg-secondary/60 text-primary">
            <CircleUserRound className="size-9" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-2xl">Minha conta</h2>
            <p className="mt-1 text-xs text-muted-foreground">E-mail</p>
            <p className="break-all font-medium">{user.email || "Não informado"}</p>
          </div>
          <span className="col-start-2 inline-flex items-center gap-2 justify-self-start rounded-full border border-primary/40 px-3 py-1.5 text-xs text-primary sm:col-start-auto">
            <ShieldCheck className="size-4" aria-hidden="true" /> Autenticada
          </span>
        </section>
        <section className="space-y-4">
          <h2 className="editorial-heading text-2xl sm:text-3xl">Backup da conta</h2>
          <div className="editorial-frame space-y-4 bg-card p-5 sm:p-6">
            <h3 className="flex items-center gap-2 font-display text-xl">
              <Download className="size-5 text-primary" aria-hidden="true" /> Exportar backup
            </h3>
            <p className="text-sm text-muted-foreground">
              Exporte personagens, personas, histórias, versões, memória e preferências do navegador
              em JSON. Fotos e outras mídias não são incluídas. O arquivo contém conteúdo pessoal.
            </p>
            <Button
              className="editorial-action"
              disabled={busy}
              onClick={() => void exportBackup()}
            >
              Exportar backup
            </Button>
          </div>
          <div className="editorial-frame space-y-3 bg-card p-5 sm:p-6">
            <h3 className="flex items-center gap-2 font-display text-xl">
              <Upload className="size-5 text-primary" aria-hidden="true" /> Restaurar como cópias
            </h3>
            <p className="text-sm text-muted-foreground">
              Nenhum conteúdo existente será substituído. Até 10 MB por arquivo.
            </p>
            {!restoreEnabled && (
              <p className="text-sm text-muted-foreground">
                A restauração estará disponível com as histórias independentes habilitadas.
              </p>
            )}
            <label className="block">
              <input
                aria-label="Selecionar backup da conta"
                className="peer sr-only"
                type="file"
                accept=".json,application/json"
                disabled={busy || !restoreEnabled}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void selectFile(f);
                }}
              />
              <span className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 text-sm hover:border-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
                <Upload className="size-4 shrink-0" aria-hidden="true" /> Selecionar arquivo JSON
              </span>
            </label>
            {pending && (
              <div className="space-y-2">
                <p className="text-sm">
                  {pending.backup.characters.length} personagens, {pending.backup.personas.length}{" "}
                  personas, {pending.backup.stories.length} histórias.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="editorial-action"
                    disabled={busy}
                    onClick={() => void restoreBackup()}
                  >
                    Confirmar restauração
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => setPending(null)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            )}
          </div>
          {status && <EditorialNotice>{status}</EditorialNotice>}
        </section>
      </div>
    </main>
  );
}
