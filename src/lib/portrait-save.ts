import { supabase } from "@/integrations/supabase/client";
import { portraitReference } from "@/lib/private-portraits";

type Bucket = "character-photos" | "persona-photos";

export function isPortraitFile(file: File): boolean {
  return (
    ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= 5 * 1024 * 1024
  );
}

/** Only compensate a write when the database actually rejected it.
 * A lost response might mean the row committed; deleting its image would break it.
 */
export function confirmedWriteRejection(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("code" in error) || typeof error.code !== "string")
    return false;
  return (
    /^(?:22|23|42)[0-9A-Z]{3}$/.test(error.code) ||
    ["PGRST116", "PGRST202", "PGRST204", "P0002"].includes(error.code)
  );
}

export async function saveWithPortrait<T>(
  file: File | null,
  existing: string,
  userId: string,
  bucket: Bucket,
  persist: (reference: string) => Promise<T>,
): Promise<T> {
  if (!file) return persist(existing);
  if (!isPortraitFile(file)) throw new Error("Escolha uma imagem JPG, PNG ou WebP com até 5 MB.");
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const storage = supabase.storage.from(bucket);
  const { error } = await storage.upload(path, file, { upsert: false, contentType: file.type });
  if (error) throw new Error("Não foi possível enviar a foto.");
  try {
    return await persist(portraitReference(bucket, path));
  } catch (failure) {
    if (confirmedWriteRejection(failure)) {
      try {
        const { error: cleanupError } = await storage.remove([path]);
        if (cleanupError) console.warn("portrait_cleanup_failed");
      } catch {
        console.warn("portrait_cleanup_failed");
      }
    } else {
      // Keep a potentially referenced file when the remote commit is uncertain.
      console.warn("portrait_write_unconfirmed");
    }
    throw failure;
  }
}
