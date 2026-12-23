import type { AgentRepliesText } from "./en";

// Errors open on an unaccented capital: lib/errors.ts only shows a server sentence verbatim when it starts A-Z.
export const fr: AgentRepliesText = {
  reply: {
    reviewCard:
      "Vérifiez la carte ci-dessus et confirmez pour saisir votre code PIN et finaliser cette transaction.",
    processed: "J'ai traité votre demande.",
    cancelled: "Transaction annulée.",
  },
  approved: {
    swap: "Échange approuvé",
    bridge: "Pont autorisé",
    savingsCreate: "Objectif d'épargne confirmé",
    savingsDeposit: "Dépôt d'épargne approuvé",
    savingsWithdraw: "Retrait d'épargne approuvé",
    withdrawal: "Retrait approuvé",
    nairaConversion: "Conversion de nairas approuvée",
    transfer: "Transfert approuvé",
  },
  done: {
    swap: "✓ Échange confirmé",
    bridge: "✓ Transfert par pont lancé",
    bridgeIn: (seconds: string) => `✓ Transfert par pont lancé en ${seconds} s`,
    savingsCreate: "✓ Objectif d'épargne créé",
    savingsCreated: (goal: string) => `✓ Objectif d'épargne « ${goal} » créé`,
    savingsDeposit: "✓ Dépôt d'épargne réussi",
    savingsDeposited: (amount: string, goal: string) =>
      `✓ ${amount} USDC déposés dans « ${goal} »`,
    savingsWithdraw: "✓ Retrait d'épargne réussi",
    savingsWithdrawn: (amount: string, goal: string) =>
      `✓ ${amount} USDC retirés de « ${goal} »`,
    withdrawal: (bank: string) => `✓ Retrait en cours vers ${bank}`,
    transfer: "✓ Transfert réussi",
    nairaConversion: (paid: string, amount: string, token: string) =>
      `✓ ${paid} payés depuis votre compte Naira Jumpa. Vos ${amount} ${token} arriveront d'ici 1 à 5 min.`,
    bankFallback: "votre banque",
    savingsFallback: "épargne",
  },
  saveBeneficiary: {
    bank: (name: string) =>
      `Voulez-vous enregistrer ce compte bancaire (${name}) comme bénéficiaire pour lui envoyer facilement de l'argent à l'avenir ?`,
    wallet: (address: string) =>
      `Voulez-vous enregistrer cette adresse de portefeuille (${address}) comme bénéficiaire pour lui envoyer facilement de l'argent à l'avenir ?`,
    bankFallback: "compte bancaire",
  },
  receipt: {
    status: {
      successful: "Réussi",
      initiated: "Lancé",
      processing: "En cours",
      delivering: "Livraison en cours",
    },
    title: {
      transfer: "Transfert",
      swap: "Échange",
      bridge: "Pont lancé",
      savingsCreated: "Objectif d'épargne créé",
      savingsDeposit: "Dépôt d'épargne",
      savingsWithdrawal: "Retrait d'épargne",
      withdrawal: "Retrait en cours",
      conversion: "Conversion en cours",
    },
    caption: {
      sent: "ENVOYÉ",
      received: "REÇU",
      bridged: "TRANSFÉRÉ",
      target: "OBJECTIF",
      deposited: "DÉPOSÉ",
      withdrawn: "RETIRÉ",
      processing: "EN COURS",
      youReceive: "VOUS RECEVEZ",
    },
    lead: {
      recipient: "Destinataire ",
      network: "Réseau ",
      networkFee: "Frais de réseau ",
      paid: "Payé ",
      received: "Reçu ",
      sent: "Envoyé ",
      fee: "Frais ",
      goalName: "Nom de l'objectif ",
      duration: "Durée ",
      initialDeposit: "Dépôt initial ",
      plan: "Plan ",
      amount: "Montant ",
      bank: "Banque ",
      accountName: "Nom du compte ",
      accountNo: "N° de compte ",
      assetWithdrawn: "Actif retiré ",
      time: "Heure ",
      paidFrom: "Payé depuis ",
      transferFee: "Frais de virement ",
      totalDebited: "Total débité ",
    },
    value: {
      wallet: "Portefeuille",
      savingsGoal: "Objectif d'épargne",
      days: (days: string) => `${days} jours`,
      nairaAccount: "Compte Naira Jumpa",
    },
  },
  error: {
    invalidRecipient:
      "Le destinataire doit être une adresse Stellar ('G...'), EVM ('0x...'), Tron ('T...') ou Solana valide.",
    tronFeeUnpaid:
      "Les frais de réseau de votre dernier transfert USDT ne sont pas encore réglés. Envoyez des USDT une fois pour les régler, puis envoyez vos TRX.",
    depositAddressMissing:
      "Adresse de dépôt manquante. Veuillez lancer un nouveau retrait.",
    onchainFailed: "Le transfert crypto sur la blockchain a échoué.",
    treasuryMissing:
      "L'adresse de trésorerie Jumpa manque pour cette commande.",
    conversionNotStarted: "Impossible de lancer la commande de conversion.",
    conversionFailed: "La commande de conversion n'a pas pu être lancée.",
    nairaSlow:
      "Votre virement en naira prend plus de temps que d'habitude et est toujours en cours. Vérifiez vos transactions avant de réessayer.",
    nairaPayoutFailed:
      "Le virement depuis votre compte Naira Jumpa n'a pas pu aboutir. Veuillez réessayer.",
  },
};
