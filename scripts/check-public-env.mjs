import { loadEnv } from "vite";
import { existsSync, readFileSync } from "node:fs";
const permitted = new Set([
  "SUPABASE_PROJECT_ID",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "VITE_SUPABASE_PROJECT_ID",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
]);
function validPublicSupabaseKey(value) {
  if (value.startsWith("sb_publishable_")) return true;
  try {
    return (
      JSON.parse(Buffer.from(value.split(".")[1], "base64url").toString("utf8")).role === "anon"
    );
  } catch {
    return false;
  }
}
const trackedEnv = existsSync(".env") ? readFileSync(".env", "utf8") : "";
const failures = new Set();
for (const line of trackedEnv.split(/\r?\n/)) {
  const content = line.trim();
  if (!content || content.startsWith("#")) continue;
  const key = content.split("=")[0].trim();
  if (!permitted.has(key)) failures.add(key);
}
for (const mode of ["production", "development"]) {
  const values = { ...loadEnv(mode, process.cwd(), ""), ...process.env };
  for (const [name, value] of Object.entries(values)) {
    if (!value) continue;
    if (name === "SUPABASE_PUBLISHABLE_KEY" || name === "VITE_SUPABASE_PUBLISHABLE_KEY") {
      if (!validPublicSupabaseKey(value)) failures.add(name);
    }
    if (
      name.startsWith("VITE_") &&
      (/SECRET|PASSWORD|SERVICE_ROLE|PRIVATE_KEY|ACCESS_TOKEN|API_KEY/i.test(name) ||
        /^(sb_secret_|sk-|AIza)/.test(value))
    )
      failures.add(name);
  }
}
if (failures.size) {
  console.error("Unsafe public configuration variables (names only): " + [...failures].join(", "));
  process.exit(1);
}
console.log("Public environment configuration checked.");
