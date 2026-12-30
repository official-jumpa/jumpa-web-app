/** A design token's value, for canvas drawing, which cannot take a CSS variable. Browser only. */
export const readToken = (name: `--${string}`): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();
