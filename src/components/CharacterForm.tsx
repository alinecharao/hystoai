import { usePrivatePortrait } from "@/lib/private-portraits";
import { useEffect, useRef, useState } from "react";
import { isPortraitFile, saveWithPortrait } from "@/lib/portrait-save";
import type { Character } from "@/lib/characters";

const EMOJIS = [
  "🙂",
  "😎",
  "🤖",
  "👻",
  "🦊",
  "🐉",
  "🧛",
  "🧚",
  "👑",
  "🎭",
  "🌸",
  "⚔️",
  "🔮",
  "🐱",
  "🚀",
  "💀",
];
const GENDERS = ["Feminino", "Masculino", "Não binário", "Outro"];
const TAG_SUGGESTIONS = [
  "Romance",
  "Fantasia",
  "Mistério",
  "Ficção científica",
  "Drama",
  "Aventura",
  "Terror",
  "Comédia",
  "Histórico",
  "Slice of life",
];

export type CharacterInput = Pick<
  Character,
  | "name"
  | "avatar"
  | "image_url"
  | "gender"
  | "tags"
  | "description"
  | "opening_scene"
  | "background"
>;

export function CharacterForm({
  initial,
  submitLabel,
  userId,
  onSubmit,
  onDelete,
}: {
  initial?: Partial<CharacterInput>;
  submitLabel: string;
  userId: string;
  onSubmit: (v: CharacterInput) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [v, setV] = useState<CharacterInput>({
    name: initial?.name ?? "",
    avatar: initial?.avatar ?? "🙂",
    image_url: initial?.image_url ?? "",
    gender: initial?.gender ?? "",
    tags: initial?.tags ?? [],
    description: initial?.description ?? "",
    opening_scene: initial?.opening_scene ?? "",
    background: initial?.background ?? "",
  });
  const image = usePrivatePortrait(v.image_url, "character-photos");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const [tagDraft, setTagDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set =
    (k: keyof CharacterInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setV((prev) => ({ ...prev, [k]: e.target.value }));

  const field =
    "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";

  function addTag(raw: string) {
    const t = raw.trim().replace(/,+$/, "");
    if (!t) return;
    setV((prev) => (prev.tags.includes(t) ? prev : { ...prev, tags: [...prev.tags, t] }));
    setTagDraft("");
  }

  function selectPhoto(file: File) {
    if (!isPortraitFile(file)) {
      setError("Escolha uma imagem JPG, PNG ou WebP com até 5 MB.");
      return;
    }
    setError(null);
    setPhotoFile(file);
    setPreview(URL.createObjectURL(file));
  }

  function clearSelection() {
    setPhotoFile(null);
    setPreview(null);
  }

  return (
    <form
      className="editorial-frame space-y-7 bg-card/95 p-4 sm:p-7"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!v.name.trim()) return setError("Dê um nome ao personagem.");
        setBusy(true);
        setError(null);
        try {
          await saveWithPortrait(photoFile, v.image_url, userId, "character-photos", (reference) =>
            onSubmit({ ...v, image_url: reference }),
          );
          clearSelection();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Erro ao salvar.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <section className="space-y-4">
        <label className="block text-sm font-medium">Foto</label>
        <div className="flex items-start gap-4">
          <div className="editorial-frame flex h-32 w-24 shrink-0 items-center justify-center overflow-hidden bg-secondary text-4xl sm:h-44 sm:w-32">
            {preview || image ? (
              <img
                referrerPolicy="no-referrer"
                src={preview || image}
                alt="Foto do personagem"
                className="size-full object-cover object-top"
              />
            ) : (
              v.avatar
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                className="rounded-full border border-border px-4 py-1.5 text-xs hover:border-primary disabled:opacity-50"
              >
                Selecionar imagem
              </button>
              {(photoFile || v.image_url) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    clearSelection();
                    setV((prev) => ({ ...prev, image_url: "" }));
                  }}
                  className="rounded-full border border-border px-4 py-1.5 text-xs text-destructive hover:border-destructive"
                >
                  Remover foto
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) selectPhoto(f);
                e.target.value = "";
              }}
            />
            <input
              className={field}
              value={v.image_url}
              disabled={busy}
              onChange={(e) => {
                clearSelection();
                set("image_url")(e);
              }}
              placeholder="ou cole o link de uma imagem (https://...)"
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Links externos podem revelar sua conexão ao serviço da imagem. O arquivo é enviado de
          forma privada somente ao salvar.
        </p>
        <div>
          <p className="mb-2 text-xs text-muted-foreground">Sem foto? Escolha um emoji.</p>
          <div className="flex flex-wrap gap-2">
            {EMOJIS.map((em) => (
              <button
                type="button"
                key={em}
                onClick={() => setV((prev) => ({ ...prev, avatar: em }))}
                className={`flex size-10 items-center justify-center rounded-lg border text-xl ${v.avatar === em ? "border-primary bg-secondary" : "border-border"}`}
              >
                {em}
              </button>
            ))}
          </div>
        </div>
      </section>

      <Field label="Nome">
        <input
          className={field}
          value={v.name}
          onChange={set("name")}
          placeholder="Ex: Luna Corvo"
        />
      </Field>

      <Field label="Gênero">
        <div className="flex flex-wrap gap-2">
          {GENDERS.map((g) => (
            <button
              type="button"
              key={g}
              onClick={() => setV((prev) => ({ ...prev, gender: g }))}
              className={`rounded-full border px-4 py-1.5 text-xs ${v.gender === g ? "border-primary bg-secondary" : "border-border"}`}
            >
              {g}
            </button>
          ))}
          <input
            className="w-40 rounded-full border border-input bg-background px-4 py-1.5 text-xs outline-none focus:border-primary"
            value={v.gender}
            onChange={set("gender")}
            placeholder="ou escreva"
          />
        </div>
      </Field>

      <Field label="Tags">
        <div className="space-y-2">
          {v.tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {v.tags.map((t) => (
                <button
                  type="button"
                  key={t}
                  onClick={() =>
                    setV((prev) => ({ ...prev, tags: prev.tags.filter((x) => x !== t) }))
                  }
                  className="rounded-full bg-secondary px-3 py-1 text-xs"
                  title="Remover"
                >
                  {t} ×
                </button>
              ))}
            </div>
          )}
          <input
            className={field}
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag(tagDraft);
              }
            }}
            placeholder="Digite e aperte Enter"
          />
          <div className="flex flex-wrap gap-2">
            {TAG_SUGGESTIONS.filter((t) => !v.tags.includes(t)).map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => addTag(t)}
                className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:border-primary hover:text-foreground"
              >
                + {t}
              </button>
            ))}
          </div>
        </div>
      </Field>

      <Field
        label="Descrição"
        hint="Apresentação do personagem, história ou ambos. Aparece no cartão e no topo do chat."
      >
        <textarea rows={3} className={field} value={v.description} onChange={set("description")} />
      </Field>

      <Field
        label="Cena de abertura"
        hint="Prepara o cenário da primeira mensagem: o que está acontecendo, o que o personagem diz e como ele age."
      >
        <textarea
          rows={5}
          className={field}
          value={v.opening_scene}
          onChange={set("opening_scene")}
        />
      </Field>

      <Field
        label="Fundo"
        hint="Detalhes para lembrar: aparência, personalidade, história, relacionamento e cenário. Inclua regras ou elementos da trama para manter as respostas consistentes."
      >
        <textarea rows={8} className={field} value={v.background} onChange={set("background")} />
      </Field>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center justify-between">
        <button
          disabled={busy}
          className="editorial-action rounded-lg px-6 py-3 text-sm font-semibold disabled:opacity-50"
        >
          {busy ? "Salvando..." : submitLabel}
        </button>
        {onDelete && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (confirm("Excluir este personagem e toda a conversa?")) await onDelete();
            }}
            className="text-sm text-destructive hover:underline"
          >
            Excluir
          </button>
        )}
      </div>
    </form>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium">{label}</label>
      {hint && <p className="mb-2 text-xs text-muted-foreground">{hint}</p>}
      {children}
    </div>
  );
}
