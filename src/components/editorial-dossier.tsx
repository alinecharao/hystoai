import { useId, useState, type ReactNode } from "react";
import { Maximize2, Minimize2, type LucideIcon } from "lucide-react";

/** Full-bleed editorial portrait, with a non-destructive fit option for
 * extremely tall or wide originals. */
export function DossierPortrait({ src, fallback }: { src: string; fallback: ReactNode }) {
  const [whole, setWhole] = useState(false);
  const [vertical, setVertical] = useState(false);
  return (
    <div
      className={`editorial-dossier-portrait ${whole ? "editorial-dossier-portrait-whole" : ""}`}
      data-vertical={vertical}
    >
      {src ? (
        <>
          <img
            aria-hidden="true"
            alt=""
            referrerPolicy="no-referrer"
            src={src}
            className="editorial-dossier-backdrop"
          />
          <div className="editorial-dossier-image-wrap">
            <img
              alt=""
              referrerPolicy="no-referrer"
              src={src}
              className="editorial-dossier-image"
              onLoad={(event) => {
                const image = event.currentTarget;
                setVertical(image.naturalHeight > image.naturalWidth * 1.15);
              }}
            />
          </div>
        </>
      ) : (
        <div className="grid size-full place-items-center bg-secondary text-7xl">{fallback}</div>
      )}
      <div className="editorial-dossier-fade" aria-hidden="true" />
      {src && (
        <button
          type="button"
          className="editorial-dossier-fit"
          aria-label={whole ? "Preencher cartão com a foto" : "Ver foto inteira"}
          title={whole ? "Preencher cartão com a foto" : "Ver foto inteira"}
          aria-pressed={whole}
          onClick={() => setWhole((previous) => !previous)}
        >
          {whole ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </button>
      )}
    </div>
  );
}

export function DossierRule() {
  return (
    <div className="editorial-dossier-rule" aria-hidden="true">
      ✦
    </div>
  );
}

/** The short preview keeps every section within reach without throwing away
 * any of the user's original character/persona text. */
export function DossierSection({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const textId = useId();
  const longer = value.length > 220 || value.split("\n").length > 4;
  return (
    <section className="editorial-dossier-section">
      <Icon className="editorial-dossier-icon" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h3 className="font-display text-xl leading-snug">{label}</h3>
        <p
          id={textId}
          className={`mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/85 ${longer && !expanded ? "line-clamp-3" : ""}`}
        >
          {value || "Não informado."}
        </p>
        {longer && (
          <button
            type="button"
            className="mt-1 text-xs font-medium text-primary underline underline-offset-4"
            aria-expanded={expanded}
            aria-controls={textId}
            onClick={() => setExpanded((previous) => !previous)}
          >
            {expanded ? "Mostrar menos" : "Ler mais"}
          </button>
        )}
      </div>
    </section>
  );
}
