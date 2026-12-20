import { usePrivatePortrait } from "@/lib/private-portraits";
import lunaPortrait from "@/assets/luna-portrait.webp";
import rexPortrait from "@/assets/rex-portrait.webp";
import helenaPortrait from "@/assets/helena-portrait.webp";
import sherlockPortrait from "@/assets/sherlock-portrait.webp";

const presetPortraits: Record<string, string> = {
  "Luna Corvo": lunaPortrait,
  "Capitão Rex": rexPortrait,
  "Dra. Helena": helenaPortrait,
  Sherlock: sherlockPortrait,
};

export function characterImage(character: { image_url: string | null; name: string }) {
  return character.image_url || presetPortraits[character.name] || "";
}

export function useCharacterImage(character: { image_url: string | null; name: string }) {
  const url = usePrivatePortrait(character.image_url, "character-photos");
  return url || presetPortraits[character.name] || "";
}
