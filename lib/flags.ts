/**
 * Circular country marks, full-bleed like the coin logos, keyed by ISO code.
 * One map so a flag fix is one file — the currency picker and the home fiat
 * cards both resolve through it and cannot disagree.
 */
export const FLAGS: Record<string, string> = {
  US: "/images/flags/us.png",
  EU: "/images/flags/eu.webp",
  NG: "/images/flags/ng.png",
  GH: "/images/flags/gh.png",
  KE: "/images/flags/ke.png",
  ZA: "/images/flags/za.png",
};

/** Flags for a person's country: the pickers and the profile. Vectors under 1 KB each. */
export const COUNTRY_FLAGS: Record<string, string> = {
  ...FLAGS,
  NG: "/images/flags/ng.svg",
  GH: "/images/flags/gh.svg",
  AR: "/images/flags/ar.svg",
  BR: "/images/flags/br.svg",
  CN: "/images/flags/cn.svg",
  CO: "/images/flags/co.svg",
  CM: "/images/flags/cm.svg",
  CI: "/images/flags/ci.svg",
  EG: "/images/flags/eg.svg",
  FR: "/images/flags/fr.svg",
  DE: "/images/flags/de.svg",
  GN: "/images/flags/gn.svg",
  SN: "/images/flags/sn.svg",
  SL: "/images/flags/sl.svg",
};
