import type { Sep24Text } from "./en";

export const fr: Sep24Text = {
  /** Both masculine: the titles below agree with them. */
  verb: {
    deposit: "Dépôt",
    withdraw: "Retrait",
  },
  blurb: {
    anclap: "Déposez ou retirez avec Anclap sur Stellar.",
    moneygram:
      "Dépôts et retraits en espèces dans les agences MoneyGram du monde entier.",
    testanchor: "Essayez un dépôt ou un retrait simulé sur Stellar Testnet.",
  },
  header: {
    title: (verb: string, anchor: string) => `${verb} via ${anchor}`,
    live: "Réel",
    paidOutFrom: "Versé depuis votre portefeuille Stellar Jumpa",
    landsIn: "Crédité sur votre portefeuille Stellar Jumpa",
    dismiss: "Fermer",
    close: "Fermer",
  },
  form: {
    youWithdraw: "Vous retirez",
    youDeposit: "Vous déposez",
    min: (amount: string) => `Min ${amount}`,
    max: (amount: string) => `Max ${amount}`,
    asset: "Actif",
    applyAmount: (amount: string) => `Utiliser ${amount}`,
    leaveBlank: (anchor: string) =>
      `Laissez vide pour saisir le montant sur ${anchor}.`,
    email: "E-mail",
    optional: "facultatif",
    emailPlaceholder: "vous@exemple.com",
    emailShared: (anchor: string) =>
      `Transmis à ${anchor} pour préremplir vos informations.`,
    fromWallet: "Depuis votre portefeuille Stellar",
    toWallet: "Vers votre portefeuille Stellar",
    copyAddress: "Copier l'adresse",
    checking: (anchor: string) => `Vérification auprès de ${anchor}…`,
    continueTo: (anchor: string) => `Continuer vers ${anchor}`,
  },
  amount: {
    aboveZero: "Saisissez un montant supérieur à 0.",
    atLeast: (anchor: string, amount: string, asset: string) =>
      `${anchor} accepte un minimum de ${amount} ${asset}.`,
    upTo: (anchor: string, amount: string, asset: string) =>
      `${anchor} accepte un maximum de ${amount} ${asset}.`,
  },
  status: {
    processing: "Traitement en cours",
    completed: "Terminé",
    awaitingPayment: "En attente de votre paiement",
    readyToSend: "Prêt à envoyer",
    failed: "Échec",
    refunded: "Remboursé",
    awaitingYou: "En attente de votre action",
    updatesAutomatically: "Mise à jour automatique",
    checking: "Vérification…",
    checkNow: "Vérifier",
  },
  steps: {
    nextTitle: "Prochaines étapes",
    confirmWithPin: "Confirmez avec votre code PIN",
    verified: "Vérifié avec votre code PIN",
    addPayoutDetails: (anchor: string) =>
      `Ajoutez vos coordonnées de versement sur ${anchor}`,
    opensSecureWindow: "Cela s'ouvre dans une fenêtre sécurisée.",
    sendAsset: (asset: string, anchor: string) =>
      `Envoyez les ${asset} à ${anchor}`,
    sendTheAsset: (asset: string) =>
      `Envoyez les ${asset} (frais pris en charge par Jumpa)`,
    feeCovered: "Jumpa prend en charge les frais de réseau.",
    paysYouOut: (anchor: string) => `${anchor} vous verse les fonds`,
    takesMinutes: "Cela peut prendre quelques minutes.",
    finishIn: (anchor: string) => `Finalisez sur ${anchor}`,
    finishInSecureWindow: (anchor: string) =>
      `Finalisez dans la fenêtre sécurisée de ${anchor}`,
    sendPayment: (anchor: string) =>
      `Envoyez votre paiement comme ${anchor} vous l'a indiqué.`,
    addDetails: "Ajoutez vos informations dans la fenêtre sécurisée.",
    confirmsPayment: (anchor: string) => `${anchor} confirme votre paiement`,
    arrivesInWallet: (asset: string) =>
      `Les ${asset} arrivent sur votre portefeuille`,
    arrivesInJumpaWallet: (asset: string) =>
      `Les ${asset} arrivent sur votre portefeuille Jumpa`,
  },
  result: {
    completeTitle: (verb: string) => `${verb} terminé`,
    payoutSent: (anchor: string) => `${anchor} a envoyé votre versement.`,
    amountInWallet: (amount: string, asset: string) =>
      `Votre portefeuille Jumpa a reçu ${amount} ${asset}.`,
    assetInWallet: (asset: string) =>
      `Vos ${asset} sont sur votre portefeuille Jumpa.`,
    done: "Terminé",
    viewOnExplorer: "Voir sur Stellar Expert",
    tryAgain: "Réessayer",
  },
  failure: {
    refundedTitle: (verb: string) => `${verb} remboursé`,
    refundedBody: (anchor: string) => `${anchor} vous a renvoyé les fonds.`,
    expiredTitle: "Session expirée",
    expiredBody: (anchor: string) =>
      `Le délai a expiré avant la fin de l'opération sur ${anchor}.`,
    failedTitle: (verb: string) => `${verb} non abouti`,
    outsideLimitsBody: (anchor: string) =>
      `Le montant était hors des limites de ${anchor}.`,
    noMarketBody: (anchor: string) =>
      `${anchor} ne peut pas traiter cet actif pour le moment.`,
    problemBody: (anchor: string) =>
      `${anchor} a signalé un problème avec cette opération.`,
  },
  errors: {
    moneygramUnavailable:
      "MoneyGram Access n'est pas encore disponible dans cette région. Choisissez Anclap ou Stellar Testnet pour continuer.",
    aboveLimit: (anchor: string, asset: string) =>
      `Ce montant dépasse la limite de ${anchor} pour ${asset}. Essayez un montant plus faible.`,
    belowMinimum: (anchor: string, asset: string) =>
      `Ce montant est inférieur au minimum de ${anchor} pour ${asset}. Essayez un montant plus élevé.`,
    partnerUnreachable: "Impossible de joindre le partenaire. Réessayez.",
    paymentNotSent: "Impossible d'envoyer le paiement. Réessayez.",
    networkError:
      "Erreur réseau lors de la connexion au partenaire. Réessayez.",
  },
  portal: {
    windowTitle: (anchor: string) => `Fenêtre sécurisée de ${anchor}`,
    notLoading: "Rien ne s'affiche ? Ouvrir dans un nouvel onglet",
    open: (anchor: string) => `Ouvrir ${anchor}`,
    reopen: (anchor: string) => `Rouvrir ${anchor}`,
    sendButton: (asset: string, anchor: string) =>
      `Envoyer les ${asset} à ${anchor}`,
  },
  summary: {
    provider: "Prestataire",
    amount: "Montant",
    reference: "Référence",
    copyReference: "Copier la référence",
    wallet: "Portefeuille",
    stellarTx: "Transaction Stellar",
  },
  pin: {
    sendingToPartner: "Envoi des fonds au partenaire…",
    connectingTo: (anchor: string) => `Connexion à ${anchor}…`,
  },
};
