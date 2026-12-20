/**
 * Canonical Jumpa Tag helpers.
 *
 * Jumpa Tag format is `@<handle>.jumpa`
 * (e.g. `@martins.jumpa`, `@ademola.jumpa`).
 */

export const JUMPA_TAG_SUFFIX = ".jumpa";

/** Extracts the bare lowercase handle (`"@martins.jumpa"` or `"martins.jumpa"` -> `"martins"`). */
export function extractJumpaHandle(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/\.jumpa$/i, "")
    .trim();
}

/** Formats a handle or tag into the canonical `@<handle>.jumpa` form. */
export function formatJumpaTag(raw?: string | null): string {
  const handle = extractJumpaHandle(raw);
  return handle ? `@${handle}${JUMPA_TAG_SUFFIX}` : "";
}
