/**
 * Text on shared components used across the app. They read it through
 * `useTranslations`, so they follow the chat's language inside it and stay
 * English everywhere else. English is the source: its shape is the contract.
 */
export const en = {
  pinSheet: {
    enterPin: "Enter your PIN",
    incorrectPin: "Incorrect PIN",
    processing: "Processing your transaction",
  },
  resultSheet: {
    retry: "Try again",
    close: "Close",
  },
  /** Spoken labels on shared controls: keypad, code boxes, sheet scrims. */
  controls: {
    deleteDigit: "Delete",
    pin: "PIN",
    verificationCode: "Verification code",
    dismiss: "Dismiss",
  },
};

export type CommonText = typeof en;
