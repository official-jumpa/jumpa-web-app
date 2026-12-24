/**
 * Text on the chat screen. English is the source: its shape is the contract
 * every other language's file must match, key for key.
 */
export const en = {
  header: {
    close: "Close chat",
    recent: "Recent",
    recentChats: "Recent chats",
    newConversation: "New conversation",
    language: "Chat language",
    dismiss: "Dismiss",
    newChat: "New chat",
    noChats: "No chats yet",
    noChatsHint: "Ask Jumpa to send, swap or save something.",
    deleteChat: (title: string) => `Delete chat: ${title}`,
    justNow: "Just now",
    minutesAgo: (minutes: number) => `${minutes}m ago`,
    hoursAgo: (hours: number) => `${hours}h ago`,
    daysAgo: (days: number) => `${days}d ago`,
  },
  view: {
    loadingHistory: "Loading history...",
    loadEarlier: (count: number) => `↑ Load earlier messages (${count} more)`,
    historyUnavailable: "Chat history could not be displayed",
    sendFailed:
      "Sorry, I had trouble sending that. Please check your connection and try again.",
  },
  intro: {
    title: "Start by sending money, swapping assets, or funding your wallet.",
  },
  /** Opening chips: `label` is shown, `prompt` is what a tap sends. */
  suggestions: {
    addFunds: { label: "Add funds", prompt: "Add funds" },
    cashIn: { label: "Cash In", prompt: "Cash In" },
    checkBalance: { label: "Check Balance", prompt: "Check Balance" },
    createSavings: { label: "Create Savings", prompt: "Create Savings" },
    swap: { label: "Swap any token", prompt: "I want to swap tokens" },
  },
  composer: {
    placeholder: "Tap to start typing...",
    field: "Message Jumpa",
    addAttachment: "Add an attachment",
    send: "Send message",
    sendIcon: "send icon",
    dictate: "Dictate a message",
    stopAndReview: "Stop recording and review",
    failedTitle: "That didn't go through",
    uploadFailed: (name: string) =>
      `We couldn't upload "${name}". Check your connection and try again.`,
    tooManyFiles: (max: number) =>
      `You can attach up to ${max} files to one message. Send these first.`,
    tooLarge: (size: string) =>
      `Files have to be under ${size}. The larger ones weren't added.`,
    voiceFailed:
      "Could not process voice note. Check your connection and try again.",
    recorder: {
      unsupported: "Audio recording is not supported in this browser.",
      denied:
        "Microphone access was denied. Please allow microphone permissions to record.",
      unavailable: "Could not access microphone.",
    },
    voiceUnavailableTitle: "Voice recording isn't available",
    voiceUnavailable:
      "Your browser doesn't have permission to record audio or doesn't support audio capture. Please enable microphone permissions in your browser settings.",
  },
  attachments: {
    /** Keyed by the menu row's source. */
    sources: { camera: "Camera", image: "Photos", file: "Files" },
    closeMenu: "Close attachment menu",
    remove: (name: string) => `Remove ${name}`,
    zoom: (name: string) => `Zoom ${name}`,
    closeZoom: "Close zoomed view",
    zoomInHint: "Tap image to zoom in • Tap outside to close",
    resetHint: "Tap image to reset • Tap outside to close",
  },
  voice: {
    cancel: "Cancel recording",
    discard: "Discard recording",
    stop: "Stop recording",
    noteName: "voice note",
    play: (name: string) => `Play ${name}`,
    pause: (name: string) => `Pause ${name}`,
    seek: (name: string) => `Seek ${name}`,
    speed: "Change playback speed",
    viewTranscript: "View transcript",
    hideTranscript: "Hide transcript",
    playRecording: "Play recording",
    pauseRecording: "Pause recording",
    seekRecording: "Seek recording",
    transcribing: "Transcribing…",
    send: "Send voice note",
    editTranscript: "Edit the transcript",
    editPlaceholder: "Edit the text if we misheard...",
  },
  address: {
    copy: (address: string) => `Copy address ${address}`,
    copied: "Address copied",
    copiedToClipboard: "Copied to clipboard",
  },
  /** What a card that fails to render leaves in its place. */
  cardFallback: {
    title: "Message card preview unavailable",
    body: "This card could not be rendered. Your chat and funds remains safe",
    quote: "Swap quote preview unavailable",
    bridge: "Bridge quote preview unavailable",
    receipt: "Receipt preview unavailable",
    transfer: "Transfer card preview unavailable",
    onramp: "Deposit card preview unavailable",
    offramp: "Withdrawal card preview unavailable",
    options: "Options card preview unavailable",
    plans: "Savings plans preview unavailable",
    contacts: "Contacts card preview unavailable",
    accounts: "Account card preview unavailable",
    sep24: "Sandbox window preview unavailable",
  },
};

export type ChatText = typeof en;
