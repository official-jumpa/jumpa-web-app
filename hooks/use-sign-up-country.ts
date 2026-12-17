"use client";

import { useState, useSyncExternalStore } from "react";
import {
  DEFAULT_PHONE_COUNTRY,
  findPhoneCountry,
  type PhoneCountry,
} from "@/lib/phone-countries";
import { readSignUpValue, SIGN_UP_KEYS, writeSignUpValue } from "@/lib/sign-up";

const subscribe = () => () => {};
const readStored = () => readSignUpValue(SIGN_UP_KEYS.country);
const readOnServer = () => null;

/** The country picked at sign-up (Nigeria until then); `pickCountry` keeps it for the phone step. */
export function useSignUpCountry() {
  const stored = useSyncExternalStore(subscribe, readStored, readOnServer);
  const [picked, setPicked] = useState<PhoneCountry | null>(null);

  const pickCountry = (next: PhoneCountry) => {
    writeSignUpValue(SIGN_UP_KEYS.country, next.code);
    setPicked(next);
  };

  return {
    country: picked ?? findPhoneCountry(stored) ?? DEFAULT_PHONE_COUNTRY,
    pickCountry,
  };
}
