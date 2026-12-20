/**
 * Canonical Jumpa Tag helpers.
 *
 * The canonical Jumpa Tag format across the entire app is `@<handle>.jumpa`
 * (e.g. `@martins.jumpa`, `@ademola.jumpa`). Older database rows may still hold
 * `<handle>@jumpa` or bare `<handle>`, so extraction and DB lookup helpers
 * transparently support all legacy variants.
 */

export const JUMPA_TAG_SUFFIX = ".jumpa";

/**
 * Extracts the bare lowercase handle from any Jumpa Tag format:
 *   "@martins.jumpa" -> "martins"
 *   "martins.jumpa"  -> "martins"
 *   "martins@jumpa"  -> "martins"
 *   "@martins@jumpa" -> "martins"
 *   "martins"        -> "martins"
 */
export function extractJumpaHandle(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/(\.jumpa|@jumpa)$/i, "")
    .replace(/^@+/, "")
    .trim();
}

/**
 * Formats any Jumpa Tag or handle into the canonical `@<handle>.jumpa` form.
 * Returns `""` when empty.
 */
export function formatJumpaTag(raw?: string | null): string {
  const handle = extractJumpaHandle(raw);
  return handle ? `@${handle}${JUMPA_TAG_SUFFIX}` : "";
}

/**
 * All stored DB variants for a handle, so queries match new `@handle.jumpa`
 * rows as well as legacy `handle@jumpa` and bare `handle` rows.
 */
export function jumpaTagDbVariants(raw?: string | null): string[] {
  const handle = extractJumpaHandle(raw);
  if (!handle) return [];
  return [
    `@${handle}.jumpa`,
    `${handle}.jumpa`,
    `${handle}@jumpa`,
    handle,
  ];
}
