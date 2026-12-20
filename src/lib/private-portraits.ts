import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { isUuid } from "@/lib/chat-validation";
type Bucket = "character-photos" | "persona-photos";
export function portraitReference(bucket: Bucket, path: string) {
  return `storage:${bucket}/${path}`;
}
/** A reference is data, never an arbitrary URL to fetch on the server. */
export function parsePortrait(
  value: string | null,
  bucket: Bucket,
  userId: string,
  backend: string,
): { path: string } | { external: string } | null {
  if (!value) return null;
  let path: string | undefined;
  if (value.startsWith("storage:")) {
    const prefix = `storage:${bucket}/`;
    if (!value.startsWith(prefix)) return null;
    path = value.slice(prefix.length);
  } else {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password) return null;
      let base: URL | undefined;
      try {
        base = new URL(backend);
      } catch {
        /* no storage config */
      }
      if (base && url.origin === base.origin) {
        const match = /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/.exec(
          url.pathname,
        );
        if (match) {
          if (match[1] !== bucket) return null;
          path = decodeURIComponent(match[2]!);
        }
      }
      if (path === undefined) return { external: url.href };
    } catch {
      return null;
    }
  }
  const [owner, ...rest] = path.split("/");
  if (
    !isUuid(owner) ||
    owner.toLowerCase() !== userId.toLowerCase() ||
    !rest.length ||
    rest.some((part) => !part || part === "." || part === ".." || !/^[a-zA-Z0-9._-]+$/.test(part))
  )
    return null;
  return { path };
}
export function usePrivatePortrait(value: string | null, bucket: Bucket): string {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const reference = parsePortrait(
    value,
    bucket,
    user.id,
    import.meta.env["VITE_SUPABASE_URL"] ?? "",
  );
  const path = reference && "path" in reference ? reference.path : null;
  const { data } = useQuery({
    queryKey: ["private-portrait", user.id, bucket, path],
    enabled: !!path,
    queryFn: async () => {
      if (!path) return "";
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 300);
      if (error) throw error;
      return data.signedUrl;
    },
    staleTime: 180000,
    gcTime: 240000,
    refetchInterval: 180000,
    retry: false,
  });
  return reference && "external" in reference ? reference.external : path ? (data ?? "") : "";
}
