"use client";

import { useState } from "react";
import { BiometricRows } from "@/components/settings/biometric-rows";
import { settingsHref } from "@/components/settings/sections";
import { SettingAction, SettingLink } from "@/components/settings/setting-row";
import {
  SettingCard,
  SettingRule,
  SettingSection,
} from "@/components/settings/setting-section";
import { ScreenHeader } from "@/components/ui/screen-header";
import { DialpadCircleIcon } from "@/components/ui/icons/dialpad-circle";
import { KeyIcon } from "@/components/ui/icons/key";
import { LockIcon } from "@/components/ui/icons/lock";
import { MobileIcon } from "@/components/ui/icons/mobile";
import { AutoLockSheet } from "@/components/settings/auto-lock-sheet";
import {
  useAutoLock,
  AUTO_LOCK_OPTIONS,
} from "@/components/auth/auto-lock-provider";
import { ACCOUNT } from "@/lib/wallet";

/** `?section=security`. */
export function SecuritySettings() {
  const [autoLockOpen, setAutoLockOpen] = useState(false);
  const { timeoutSetting, updateTimeoutSetting } = useAutoLock();

  const currentOption = AUTO_LOCK_OPTIONS.find(
    (opt) => opt.id === timeoutSetting,
  );

  return (
    <div className="px-4.5 pt-[calc(env(safe-area-inset-top)+21px)] pb-12">
      <ScreenHeader back={settingsHref()} title="Security" titleWeight="medium" />

      <div className="mt-4.25 flex flex-col gap-4">
        <SettingSection label="PINs">
          {/* hide the biometrics. it will only be used for the app */}
          {/* <SettingCard>
            <BiometricRows
              account={{ id: ACCOUNT.firstName, name: ACCOUNT.firstName }}
            />
          </SettingCard> */}

          <SettingCard>
            <SettingLink
              href={settingsHref("transaction-pin")}
              icon={DialpadCircleIcon}
              label="Change Transaction PIN"
            />
            <SettingRule />
            <SettingLink
              href={settingsHref("forgot-transaction-pin")}
              icon={DialpadCircleIcon}
              label="Forgot Transaction PIN?"
            />
          </SettingCard>

          <SettingCard>
            <SettingLink
              href={settingsHref("login-pin")}
              icon={DialpadCircleIcon}
              label="Change Login PIN"
            />
            <SettingRule />
            <SettingLink
              href={settingsHref("forgot-login-pin")}
              icon={DialpadCircleIcon}
              label="Forgot Login PIN?"
            />
          </SettingCard>
        </SettingSection>

        <AutoLockSheet
          isOpen={autoLockOpen}
          onClose={() => setAutoLockOpen(false)}
          currentTimeout={timeoutSetting}
          onSelect={updateTimeoutSetting}
        />

        <SettingSection label="Devices">
          <SettingCard>
            <SettingAction
              onClick={() => setAutoLockOpen(true)}
              icon={LockIcon}
              label="Auto-Lock"
              value={currentOption?.label ?? "15 minutes"}
            />
            <SettingRule />
            <SettingLink
              href={settingsHref("devices")}
              icon={MobileIcon}
              label="See where you're logged in"
            />
          </SettingCard>
        </SettingSection>

        {/* Two separate cards here, not one card with a rule — that is the design. */}
        <SettingSection label="Wallet Security">
          <SettingCard>
            <SettingLink
              href={settingsHref("private-key")}
              icon={KeyIcon}
              label="Export Private Key"
            />
            <SettingRule />
            <SettingLink
              href={settingsHref("seed-phrase")}
              icon={KeyIcon}
              label="Export Seed Phrase"
            />
          </SettingCard>
        </SettingSection>
      </div>
    </div>
  );
}
