export function narrativePlugins(text: unknown) {
  const value = typeof text === "string" ? text : "";
  return { code: /(?:^|\n)\s*(?:```|~~~)/.test(value), math: /\$|\\[([]/.test(value) };
}
