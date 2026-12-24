import type { CardsText } from "./en";

export const fr: CardsText = {
  common: {
    youPay: "VOUS PAYEZ",
    youReceive: "VOUS RECEVEZ",
    calculating: "Calcul en cours…",
    confirm: "Confirmer",
    cancel: "Annuler",
    copy: "Copier",
    copied: "Copié",
    on: "sur",
    network: "Réseau",
  },
  status: {
    awaitingTransfer: "En attente du virement",
    delivering: "Envoi en cours",
    completed: "Terminé",
    successful: "Réussi",
    failed: "Échec",
    error: "Erreur",
    cancelled: "Annulé",
    ready: "Prêt",
  },
  bank: {
    bankName: "Banque",
    accountName: "Titulaire du compte",
    account: "COMPTE",
    accountNumber: "NUMÉRO DE COMPTE",
  },
  reference: {
    label: "Référence de paiement :",
    copyHint: "Cliquez pour copier la référence complète",
    copied: "Copié !",
  },
  options: {
    sendThis: (what: string) => `Envoyer : ${what.toLowerCase()}`,
  },
  quote: {
    title: "Échange",
    swapDirection: "Inverser le sens de l'échange",
    rate: "Taux ",
    fee: "Frais ",
  },
  bridge: {
    title: "Pont",
  },
  receipt: {
    title: "Reçu de transaction",
    status: "STATUT",
    verify: "Vérifier sur l'explorateur",
  },
  transfer: {
    recipient: "Destinataire",
    amount: "MONTANT",
    balance: "Solde -",
  },
  accounts: {
    title: "Coordonnées du compte",
  },
  onramp: {
    title: "Achat crypto/Dépôt",
    received: "Virement reçu. Envoi de vos tokens en cours…",
    notSeenYet:
      "Nous ne voyons pas encore votre virement : il peut mettre une minute à apparaître. Nous continuons de vérifier.",
    verifyFailed: "Impossible de vérifier le paiement. Réessayez.",
    networkError:
      "Erreur réseau pendant la vérification du statut. Veuillez réessayer.",
    failed:
      "Ce dépôt a expiré ou n'a pas abouti. Si vous avez déjà payé, envoyez votre reçu au Support.",
    bankError:
      "Impossible de charger les coordonnées bancaires. Veuillez réessayer.",
    checking: "Vérification…",
    refresh: "Actualiser le statut",
    sent: "J'ai envoyé l'argent",
  },
  offramp: {
    title: "Retrait/Encaissement",
    cancelled: "Ce retrait a été annulé.",
    failed: "Impossible de traiter le retrait. Veuillez réessayer.",
    change: "Modifier",
    changeReply: "Changer le compte bancaire de destination",
    serviceFee: "Frais de service",
    networkFee: "Frais de réseau",
    totalFromBalance: "Total débité du solde",
    fees: "Frais",
    feesFromAmount: "Déduits de ce montant",
  },
  sep24: {
    withdrawTitle: "Retrait partenaire",
    depositTitle: "Dépôt partenaire",
    provider: "Prestataire",
    type: "Type",
    withdraw: "Retrait",
    deposit: "Dépôt",
    settled: "Réglé",
    amount: "Montant",
    stellarTx: "Transaction Stellar",
    continue: "Continuer",
  },
};
