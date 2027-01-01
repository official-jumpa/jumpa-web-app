import type { ErrorSubject } from "@/lib/errors";
import type { ErrorsText } from "./en";

/** Each subject with its article, since French agrees it with the noun. */
const THIS: Record<ErrorSubject, string> = {
  transaction: "cette transaction",
  transfer: "ce transfert",
  swap: "cet échange",
  deposit: "ce dépôt",
  withdrawal: "ce retrait",
};

const THE: Record<ErrorSubject, string> = {
  transaction: "la transaction",
  transfer: "le transfert",
  swap: "l'échange",
  deposit: "le dépôt",
  withdrawal: "le retrait",
};

export const fr: ErrorsText = {
  offline: {
    title: "Vous êtes hors ligne",
    message:
      "Impossible de joindre Jumpa. Vérifiez votre connexion et réessayez. Rien n'a quitté votre portefeuille.",
  },
  unavailable: {
    title: "Jumpa est très sollicité",
    message:
      "Notre prestataire n'a pas répondu. Rien n'a quitté votre portefeuille. Veuillez réessayer dans quelques minutes.",
  },
  session: {
    title: "Session expirée",
    message:
      "Reconnectez-vous pour continuer. Rien n'a quitté votre portefeuille.",
  },
  unknown: {
    title: "L'opération n'a pas abouti",
    message:
      "Un problème est survenu de notre côté et la transaction n'a pas été effectuée. Rien n'a quitté votre portefeuille.",
  },
  alreadySubmitted: {
    title: "Déjà soumise",
    message:
      "Cette opération a déjà été soumise, elle n'a donc pas été renvoyée. Consultez Transactions pour connaître son statut.",
  },
  savingsNotReady: {
    title: "L'épargne n'est pas encore disponible",
    message:
      "Ce produit d'épargne n'est pas activé sur votre compte. Rien n'a quitté votre portefeuille.",
  },
  pinLocked: {
    title: "Trop de tentatives de code PIN",
    message:
      "Ce portefeuille se verrouille quelques minutes après cinq codes PIN incorrects. Rien n'a quitté votre portefeuille.",
  },
  walletNotFound: {
    title: "Portefeuille introuvable",
    message:
      "Ce portefeuille n'est pas disponible pour le moment. Reconnectez-vous pour continuer. Rien n'a quitté votre portefeuille.",
  },
  walletLocked: {
    title: "Impossible de déverrouiller votre portefeuille",
    message:
      "Votre code PIN n'a pas déverrouillé le portefeuille. Vérifiez-le et réessayez. Rien n'a quitté votre portefeuille.",
  },
  insufficient: {
    title: "Solde insuffisant",
    message: (subject: ErrorSubject) =>
      `Votre portefeuille ne contient pas assez pour ${THIS[subject]}. Ajoutez des fonds ou réduisez le montant, puis réessayez.`,
  },
  inactive: {
    title: "Ce compte n'est pas encore actif",
    message:
      "Un compte Stellar a besoin d'un petit solde de départ avant de pouvoir envoyer ou recevoir. Approvisionnez-le, puis réessayez.",
  },
  noTrust: {
    title: "Cet actif n'est pas encore accepté",
    message:
      "Le compte n'a pas de ligne de confiance pour cet actif et ne peut donc pas le détenir. Rien n'a quitté votre portefeuille.",
  },
  staleQuote: {
    title: "Le prix a changé",
    message: (subject: ErrorSubject) =>
      `Votre devis n'est plus valable, ${THE[subject]} n'a donc pas abouti. Rien n'a quitté votre portefeuille. Demandez un nouveau devis et réessayez.`,
  },
  notFound: {
    title: "Élément introuvable",
    message:
      "Cet élément n'est plus disponible. Revenez en arrière et choisissez-le à nouveau. Rien n'a quitté votre portefeuille.",
  },
  gasSponsorUnavailable: {
    title: "Frais sans gaz indisponibles",
    message:
      "La prise en charge des frais réseau est temporairement indisponible. Rien n'a quitté votre portefeuille. Réessayez plus tard ou ajoutez un peu d'actif natif pour couvrir les frais.",
  },
};
