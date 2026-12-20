"use client";

import { useState } from "react";
import {
  AUTO_LOCK_OPTIONS,
  useAutoLock,
} from "@/components/auth/auto-lock-provider";
import { AccountActions } from "@/components/settings/account-actions";
import { AutoLockSheet } from "@/components/settings/auto-lock-sheet";
import { settingsHref } from "@/components/settings/sections";
import { SettingAction, SettingLink } from "@/components/settings/setting-row";
import {
  SettingCard,
  SettingRule,
  SettingSection,
} from "@/components/settings/setting-section";
import { DialpadCircleIcon } from "@/components/ui/icons/dialpad-circle";
import { KeyIcon } from "@/components/ui/icons/key";
import { LockIcon } from "@/components/ui/icons/lock";
import { MobileIcon } from "@/components/ui/icons/mobile";
import { ScreenHeader } from "@/components/ui/screen-header";

/**
 * The settings landing: Security (PINs, Devices, Wallet Security) + Account Actions.
 * Everyday account tools (rates, statements, referrals, notifications, support) live on /profile.
 */
export function SettingsIndex() {
  const [autoLockOpen, setAutoLockOpen] = useState(false);
  const { timeoutSetting, updateTimeoutSetting } = useAutoLock();

  const currentOption = AUTO_LOCK_OPTIONS.find(
    (opt) => opt.id === timeoutSetting,
  );

  return (
    <div className="px-4.5 pt-[calc(env(safe-area-inset-top)+21px)] pb-12">
      <ScreenHeader back="/profile" title="Settings" titleWeight="medium" />

      <div className="mt-4.25 flex flex-col gap-4">
        <SettingSection label="PINs">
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

        <AccountActions />
      </div>
    </div>
  );
}
