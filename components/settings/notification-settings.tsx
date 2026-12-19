"use client";

import { useCallback, useEffect, useState } from "react";
import { settingsHref } from "@/components/settings/sections";
import { SettingRow } from "@/components/settings/setting-row";
import {
  SettingCard,
  SettingRule,
  SettingSection,
} from "@/components/settings/setting-section";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Toggle } from "@/components/settings/toggle";
import { BellAltIcon } from "@/components/ui/icons/bell-alt";
import type { IUserPreference } from "@/models/UserPreference";

interface NotificationSettingsProps {
  initialPreferences?: IUserPreference;
}

const DEFAULTS = {
  pushNotifications: true,
  emailNotifications: true,
  transactionEmails: true,
  newLoginDetected: true,
  haptics: true,
  inAppSounds: true,
};

/** `?section=notifications`. */
export function NotificationSettings({
  initialPreferences,
}: NotificationSettingsProps = {}) {
  const [prefs, setPrefs] = useState({
    pushNotifications: initialPreferences?.pushNotifications ?? DEFAULTS.pushNotifications,
    emailNotifications: initialPreferences?.emailNotifications ?? DEFAULTS.emailNotifications,
    transactionEmails: initialPreferences?.transactionEmails ?? DEFAULTS.transactionEmails,
    newLoginDetected: initialPreferences?.newLoginDetected ?? DEFAULTS.newLoginDetected,
    haptics: initialPreferences?.haptics ?? DEFAULTS.haptics,
    inAppSounds: initialPreferences?.inAppSounds ?? DEFAULTS.inAppSounds,
  });

  // Client-side fallback if initialPreferences was not provided
  const loadPreferences = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/user");
      if (!res.ok) return;
      const data = await res.json();
      if (data?.preferences) {
        setPrefs({
          pushNotifications: data.preferences.pushNotifications ?? DEFAULTS.pushNotifications,
          emailNotifications: data.preferences.emailNotifications ?? DEFAULTS.emailNotifications,
          transactionEmails: data.preferences.transactionEmails ?? DEFAULTS.transactionEmails,
          newLoginDetected: data.preferences.newLoginDetected ?? DEFAULTS.newLoginDetected,
          haptics: data.preferences.haptics ?? DEFAULTS.haptics,
          inAppSounds: data.preferences.inAppSounds ?? DEFAULTS.inAppSounds,
        });
      }
    } catch (err) {
      console.warn("[NotificationSettings] preferences:", err);
    }
  }, []);

  useEffect(() => {
    if (initialPreferences !== undefined) return;
    loadPreferences();
  }, [initialPreferences, loadPreferences]);

  const handleToggle = async (
    key: "pushNotifications" | "transactionEmails" | "newLoginDetected" | "haptics" | "inAppSounds",
    value: boolean,
  ) => {
    const previous = prefs[key];
    // 1. Optimistic update
    setPrefs((prev) => ({ ...prev, [key]: value }));
    if (key === "haptics") {
      try {
        localStorage.setItem("jumpa_haptics", String(value));
      } catch { }
    }

    // 2. Persist to DB
    try {
      const res = await fetch("/api/v1/user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      console.error(`[NotificationSettings] Failed to update ${key}:`, err);
      // Revert on failure
      setPrefs((prev) => ({ ...prev, [key]: previous }));
    }
  };

  return (
    <div className="px-4.5 pt-[calc(env(safe-area-inset-top)+21px)] pb-12">
      <ScreenHeader back={settingsHref()} title="Notifications" titleWeight="medium" />

      <div className="mt-4.25 flex flex-col gap-7.25">
        <SettingSection label="General">
          <SettingCard>
            <SettingRow
              icon={BellAltIcon}
              label="Push Notifications"
              action={
                <Toggle
                  label="Push notifications"
                  checked={prefs.pushNotifications}
                  onChange={(val) => handleToggle("pushNotifications", val)}
                />
              }
            />
            <SettingRule />
            <SettingRow
              icon={BellAltIcon}
              label="Haptics"
              action={
                <Toggle
                  label="Haptics"
                  checked={prefs.haptics}
                  onChange={(val) => handleToggle("haptics", val)}
                />
              }
            />
            <SettingRule />
            <SettingRow
              icon={BellAltIcon}
              label="In App Sounds"
              action={
                <Toggle
                  label="In app sounds"
                  checked={prefs.inAppSounds}
                  onChange={(val) => handleToggle("inAppSounds", val)}
                />
              }
            />
            <SettingRule />
            <SettingRow
              icon={BellAltIcon}
              label="Deposits & Withdrawals"
              action={
                <Toggle
                  label="Deposits & withdrawals"
                  checked={prefs.transactionEmails}
                  onChange={(val) => handleToggle("transactionEmails", val)}
                />
              }
            />
          </SettingCard>
        </SettingSection>

        <SettingSection label="Security">
          <SettingCard>
            <SettingRow
              icon={BellAltIcon}
              label="New Login Alert"
              action={
                <Toggle
                  label="New login alert"
                  checked={prefs.newLoginDetected}
                  onChange={(val) => handleToggle("newLoginDetected", val)}
                />
              }
            />
          </SettingCard>
        </SettingSection>
      </div>
    </div>
  );
}
