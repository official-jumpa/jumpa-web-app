import type { ChatText } from "./en";

export const fr: ChatText = {
  header: {
    close: "Fermer la discussion",
    recent: "Récentes",
    recentChats: "Discussions récentes",
    newConversation: "Nouvelle discussion",
    language: "Langue de la discussion",
    dismiss: "Fermer",
    newChat: "Nouvelle discussion",
    noChats: "Aucune discussion pour l'instant",
    noChatsHint: "Demandez à Jumpa d'envoyer, d'échanger ou d'épargner.",
    deleteChat: (title: string) => `Supprimer la discussion : ${title}`,
    justNow: "À l'instant",
    minutesAgo: (minutes: number) => `il y a ${minutes} min`,
    hoursAgo: (hours: number) => `il y a ${hours} h`,
    daysAgo: (days: number) => `il y a ${days} j`,
  },
  view: {
    loadingHistory: "Chargement de l'historique...",
    loadEarlier: (count: number) =>
      `↑ Afficher les messages précédents (${count} de plus)`,
    historyUnavailable: "Impossible d'afficher l'historique de la discussion",
    sendFailed:
      "Désolé, je n'ai pas pu envoyer ce message. Vérifiez votre connexion et réessayez.",
  },
  intro: {
    title:
      "Envoyez de l'argent, échangez des actifs ou rechargez votre portefeuille.",
  },
  // Labels kept short so the first row still holds three chips.
  suggestions: {
    addFunds: { label: "Ajouter des fonds", prompt: "Ajouter des fonds" },
    cashIn: { label: "Déposer", prompt: "Déposer" },
    checkBalance: { label: "Solde", prompt: "Voir mon solde" },
    createSavings: { label: "Créer une épargne", prompt: "Créer une épargne" },
    swap: {
      label: "Échanger des tokens",
      prompt: "Je veux échanger des tokens",
    },
  },
  composer: {
    placeholder: "Touchez pour écrire...",
    field: "Écrire à Jumpa",
    addAttachment: "Ajouter une pièce jointe",
    send: "Envoyer le message",
    sendIcon: "icône d'envoi",
    dictate: "Dicter un message",
    stopAndReview: "Arrêter et réécouter l'enregistrement",
    failedTitle: "Ça n'a pas fonctionné",
    uploadFailed: (name: string) =>
      `Nous n'avons pas pu importer « ${name} ». Vérifiez votre connexion et réessayez.`,
    tooManyFiles: (max: number) =>
      `Vous pouvez joindre jusqu'à ${max} fichiers par message. Envoyez d'abord ceux-ci.`,
    tooLarge: (size: string) =>
      `Chaque fichier doit faire moins de ${size}. Les plus lourds n'ont pas été ajoutés.`,
    voiceFailed:
      "Impossible de traiter le message vocal. Vérifiez votre connexion et réessayez.",
    voiceUnavailableTitle: "L'enregistrement vocal n'est pas disponible",
    recorder: {
      unsupported:
        "L'enregistrement audio n'est pas pris en charge par ce navigateur.",
      denied:
        "L'accès au micro a été refusé. Autorisez le micro pour enregistrer.",
      unavailable: "Impossible d'accéder au micro.",
    },
    voiceUnavailable:
      "Votre navigateur n'a pas l'autorisation d'enregistrer du son ou ne prend pas en charge l'enregistrement audio. Autorisez l'accès au micro dans les réglages de votre navigateur.",
  },
  attachments: {
    sources: { camera: "Caméra", image: "Photos", file: "Fichiers" },
    closeMenu: "Fermer le menu des pièces jointes",
    remove: (name: string) => `Retirer ${name}`,
    zoom: (name: string) => `Agrandir ${name}`,
    closeZoom: "Fermer l'aperçu",
    zoomInHint: "Touchez l'image pour zoomer • Touchez à côté pour fermer",
    resetHint:
      "Touchez l'image pour réinitialiser • Touchez à côté pour fermer",
  },
  voice: {
    cancel: "Annuler l'enregistrement",
    discard: "Supprimer l'enregistrement",
    stop: "Arrêter l'enregistrement",
    noteName: "message vocal",
    play: (name: string) => `Lire ${name}`,
    pause: (name: string) => `Mettre ${name} en pause`,
    seek: (name: string) => `Se déplacer dans ${name}`,
    speed: "Changer la vitesse de lecture",
    viewTranscript: "Voir la transcription",
    hideTranscript: "Masquer la transcription",
    playRecording: "Écouter l'enregistrement",
    pauseRecording: "Mettre l'enregistrement en pause",
    seekRecording: "Se déplacer dans l'enregistrement",
    transcribing: "Transcription…",
    send: "Envoyer le message vocal",
    editTranscript: "Modifier la transcription",
    editPlaceholder: "Corrigez le texte si nous avons mal entendu...",
  },
  address: {
    copy: (address: string) => `Copier l'adresse ${address}`,
    copied: "Adresse copiée",
    copiedToClipboard: "Copié dans le presse-papiers",
  },
  cardFallback: {
    title: "Aperçu de la carte indisponible",
    body: "Cette carte n'a pas pu s'afficher. Votre discussion et vos fonds restent en sécurité",
    quote: "Aperçu du devis d'échange indisponible",
    bridge: "Aperçu du devis de pont indisponible",
    receipt: "Aperçu du reçu indisponible",
    transfer: "Aperçu du transfert indisponible",
    onramp: "Aperçu du dépôt indisponible",
    offramp: "Aperçu du retrait indisponible",
    options: "Aperçu des options indisponible",
    plans: "Aperçu des plans d'épargne indisponible",
    contacts: "Aperçu des contacts indisponible",
    accounts: "Aperçu du compte indisponible",
    sep24: "Aperçu de la fenêtre de test indisponible",
  },
};
