import type { IntentPatterns } from "./types";

/** Letters either side, so accented words get real word boundaries (\b treats "é" as a gap). */
const START = "(?<![\\p{L}\\p{N}])";
const END = "(?![\\p{L}\\p{N}])";

/** Whole words. */
const words = (...list: string[]) =>
  new RegExp(`${START}(?:${list.join("|")})${END}`, "iu");

/** Word stems, so every conjugation counts: "envoi" covers envoie, envoyez, envoyer… */
const stems = (...list: string[]) =>
  new RegExp(`${START}(?:${list.join("|")})\\p{L}*`, "iu");

const YES =
  "oui|ouais|ok|okay|d['’]accord|daccord|confirm(?:e|é|er|ez)|valid(?:e|er|ez)|vas[-\\s]y|allez[-\\s]y|c['’]est bon|envoie[-\\s]le";

export const fr: IntentPatterns = {
  lookup: words(
    "solde",
    "soldes",
    "portefeuille",
    "avoirs",
    "patrimoine",
    "historique",
    "compte\\s+naira",
  ),
  transactional: stems(
    "envo[iy]",
    "transf[eéè]r",
    "vir",
    "pa[iy]",
    "[eé]chang",
    "convert",
    "ach[eè]t",
    "d[eé]p[oô]s",
    "d[eé]p[oô]t",
    "retir",
    "retrait",
    "vend",
    "encaiss",
  ),
  bank: words("banque", "compte"),
  // French spaces its punctuation: "D'accord !".
  affirmative: new RegExp(`^(?:${YES})\\s*[.!]*$`, "iu"),
  affirmativeLead: new RegExp(`^(?:${YES})${END}`, "iu"),
  modifying: stems(
    "ajout",
    "chang",
    "modifi",
    "frais",
    "compte",
    "banque",
    "plut[oô]t",
    "autre",
    "diff[eé]rent",
    "refai",
    "recommenc",
    "mettre [aà] jour",
    "mets [aà] jour",
  ),
};
