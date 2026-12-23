import type { AgentCardsText } from "./en";

export const fr: AgentCardsText = {
  common: {
    customAmount: "Montant personnalisé",
    youPay: "VOUS PAYEZ",
    youReceive: "VOUS RECEVEZ",
    accountNumber: "NUMÉRO DE COMPTE",
    accountName: "Titulaire du compte",
    bankName: "Banque",
    copy: "Copier",
    confirm: "Confirmer",
    tokenOn: (token: string, network: string) => `${token} sur ${network}`,
  },
  nairaAccount: {
    title: "Compte Jumpa Naira",
    account: "Compte",
    balance: "Solde",
    sendToIt: "Envoyer sur mon compte Jumpa Naira",
  },
  transfer: {
    title: "Transférer des fonds",
    youllSend: "VOUS ENVOYEZ",
    prompt: "Confirmez les détails du transfert",
  },
  swap: {
    title: "Échange",
    testnetDescription: "Jetons de test",
    mainnetDescription: "Fonds réels de votre portefeuille",
    onNetwork: (network: string) => `Échanger sur ${network}`,
    from: (token: string) => `Échanger des ${token}`,
    receive: (token: string) => `Recevoir des ${token}`,
    amountIn: (token: string) => `Montant en ${token}`,
    all: (amount: string, token: string) =>
      `Tout échanger (${amount} ${token})`,
    half: (amount: string, token: string) =>
      `Échanger la moitié (${amount} ${token})`,
    amountReply: (amount: string, from: string, to: string, network: string) =>
      `Échanger ${amount} ${from} contre ${to} sur Stellar ${network}`,
  },
  bridge: {
    title: "Pont",
    arrival: "Arrivée ",
    rate: "Taux ",
    fee: "Frais ",
    from: (chain: string) => `Pont depuis ${chain}`,
    to: (chain: string) => `Pont vers ${chain}`,
    amountPlaceholder: "Saisissez le montant en USDC",
  },
  onramp: {
    title: "Achat crypto / Dépôt",
    depositFor: (naira: string, where: string) =>
      `Déposer ₦${naira} pour ${where}`,
    minPlaceholder: (min: string) => `Montant en naira, ₦${min} minimum`,
    buyToken: (token: string) => `Acheter ${token}`,
    nairaFeeHandle: (fee: string) => `Compte Jumpa Naira · Frais ₦${fee}`,
    totalDebit: "DÉBIT TOTAL (FRAIS INCLUS)",
    receiveOn: (amount: string, token: string, chain: string) =>
      `Recevoir ~${amount} ${token} sur ${chain}`,
    payElsewhere: "Payer depuis une autre banque",
    payElsewhereDescription: (naira: string) =>
      `Virer ₦${naira} depuis une banque externe`,
    payElsewhereReply: (amount: string, token: string, chain?: string) =>
      `Payer depuis une autre banque : ${amount} ${token}${chain ? ` sur ${chain}` : ""}`,
    funded: "J'ai approvisionné mon compte",
    fundedDescription: "Revérifier le solde et continuer",
    fundedReply: (amount: string, token: string, chain?: string) =>
      `J'ai approvisionné mon compte Jumpa Naira, acheter ${amount} ${token}${chain ? ` sur ${chain}` : ""}`,
    expiresAt: (time: string) =>
      `Ce compte expire à ${time}. Payez avant cette heure.`,
    exactAmountNote:
      "Virez le montant exact depuis un compte bancaire à votre nom.",
    customTitle: (token: string) => `Acheter des ${token} en NGN`,
    customExactNote: (naira: string) =>
      `Virez exactement ₦${naira} depuis un compte bancaire à votre nom.`,
    customLockedNote: (amount: string, token: string) =>
      `${amount} ${token} sont réservés pour cette commande et arrivent sur votre portefeuille Stellar Jumpa dès que le virement est confirmé.`,
  },
  offramp: {
    title: "Retrait",
    sell: (token: string, network?: string) =>
      network ? `Vendre mes ${token} sur ${network}` : `Vendre mes ${token}`,
    enterAnotherAccount: "Saisir un autre numéro de compte",
    accountNumberPlaceholder: "Numéro de compte à 10 chiffres",
    savedAccountTitle: "Compte enregistré",
    savedBankAccount: "Compte bancaire enregistré",
    sendTo: (accountNumber?: string, bankName?: string) =>
      `Envoyer sur le compte ${accountNumber} chez ${bankName}`,
    enterBankName: "Saisir le nom de la banque",
    bankNamePlaceholder: "Nom de la banque",
    bridgeDescription: (chain: string) =>
      `Déplacez vos USDC sur ${chain} pour retirer vers votre banque tout de suite`,
    bridgeReply: (chain: string) => `Passer mes USDC sur ${chain} via le pont`,
  },
  plan: {
    kind: { lock: "Bloquée", circle: "Cercle", individual: "Objectif" },
    noDeadline: "Sans échéance",
    daysLeft: (days: number) =>
      `${days} jour${days === 1 ? "" : "s"} restant${days === 1 ? "" : "s"}`,
    status: {
      Active: "Active",
      Matured: "Arrivée à échéance",
      Completed: "Terminée",
      Closed: "Clôturée",
      Paused: "En pause",
    },
  },
  savings: {
    categories: {
      rent: "Loyer",
      travel: "Voyage",
      groceries: "Courses",
      transportation: "Transport",
      others: "Autres",
    },
    categoryPlaceholder: "Saisissez une catégorie",
    amountPlaceholder: "Saisissez un montant",
    days: (days: number) => `${days} jours`,
    customDuration: "Personnalisé",
    durationPlaceholder: "Nombre de jours",
    skipDeposit: "$0 (Passer pour l'instant)",
    usdPlaceholder: "Montant en USD",
    fallbackCategory: "Épargne",
    goalHandle: (category: string, days: number) =>
      `${category} • ${days} jours`,
    initialDeposit: "DÉPÔT INITIAL",
    targetAmount: "MONTANT CIBLE",
    confirmCreate: (name: string) =>
      `Confirmez la création de l'épargne ${name}`,
    createGoal: "Créer un objectif d'épargne",
    createGoalReply: "Je veux créer un objectif d'épargne",
    depositTo: (name: string) => `Déposer sur ${name}`,
    withdrawFrom: (name: string) => `Retirer de ${name}`,
    progressHandle: (current: string, target: string) =>
      `Actuel : $${current} • Objectif : $${target}`,
    youllDeposit: "VOUS DÉPOSEZ",
    confirmDeposit: (name: string) => `Confirmez le dépôt sur ${name}`,
    fullBalance: (amount: string) => `Solde total ($${amount})`,
    maxPlaceholder: (amount: string) => `Montant (max $${amount})`,
    earlyPenalty: (amount: string) =>
      `Retrait anticipé (pénalité de 5% : -$${amount})`,
    netPayout: (amount: string) =>
      `Versement net au portefeuille : $${amount} USDC`,
    youllReceive: "VOUS RECEVREZ",
    confirmWithdraw: (name: string) => `Confirmez le retrait de ${name}`,
  },
};
