import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { NotificationSettings } from "@/components/settings/notification-settings";
import { PinFlow } from "@/components/settings/pin-flow/pin-flow";
import {
  isSettingsSection,
  SETTINGS_SECTIONS,
  settingsHref,
} from "@/components/settings/sections";
import { SecuritySettings } from "@/components/settings/security-settings";
import { DeleteAccount } from "@/components/settings/delete-account";
import { DevicesSettings } from "@/components/settings/devices-settings";
import { ExportSecret } from "@/components/settings/export-secret";
import { SettingsIndex } from "@/components/settings/settings-index";
import { SignoutDevice } from "@/components/settings/signout-device";
import { StatementSheet } from "@/components/settings/statement-sheet";
import { isPinFlow } from "@/lib/pin-flows";
import {
  isStatementKind,
  statementHref,
} from "@/lib/statements";
import { getAccountClosureChecks } from "@/lib/functions/accountClosureFunctions";
import { getCachedAuthSession } from "@/lib/functions/permissionFunctions";
import { getUserPreferences } from "@/lib/functions/userFunctions";

interface SettingsPageProps {
  searchParams: Promise<{ section?: string; kind?: string }>;
}

export async function generateMetadata({
  searchParams,
}: SettingsPageProps): Promise<Metadata> {
  const { section, kind } = await searchParams;
  if (!section || !isSettingsSection(section)) return { title: "Settings" };
  if (section === "statements" && kind && isStatementKind(kind)) {
    return { title: "Account Statement" };
  }
  return { title: SETTINGS_SECTIONS[section].title };
}

/**
 * Settings and every screen under it. The sections used to be four levels of
 * nested route; they are one `?section=` on this route now.
 */
export default async function SettingsPage({
  searchParams,
}: SettingsPageProps) {
  const { section, kind } = await searchParams;
  if (!section) return <SettingsIndex />;
  if (!isSettingsSection(section)) notFound();

  // Security now lives at the root of /profile/settings; old links redirect cleanly.
  if (section === "security") redirect(settingsHref());
  if (section === "devices") return <DevicesSettings />;
  if (section === "signout") return <SignoutDevice />;
  if (section === "delete") {
    const session = await getCachedAuthSession();
    if (!session?.user?.id) redirect("/onboarding");
    const checks = await getAccountClosureChecks(session.user.id);
    return (
      <DeleteAccount
        checks={checks}
        name={session.user.name}
        image={session.user.image}
      />
    );
  }
  if (section === "notifications") {
    let initialPreferences;
    try {
      const session = await getCachedAuthSession();
      if (session?.user?.id) {
        initialPreferences = await getUserPreferences(session.user.id);
      }
    } catch (err) {
      console.warn("[SettingsPage SSR]:", err);
    }
    return <NotificationSettings initialPreferences={initialPreferences} />;
  }
  // Currency Rates is a Home shortcut too now; old links land on its own route.
  if (section === "rates") redirect("/rates");
  if (section === "private-key" || section === "seed-phrase") {
    return <ExportSecret kind={section} />;
  }

  if (section === "statements") {
    // The kind chooser screen is gone at the client's ask; the form's own chips
    // do that job, so a bare `?section=statements` opens it on the full history.
    if (!kind) redirect(statementHref("general"));
    if (!isStatementKind(kind)) notFound();
    let accountEmail: string | undefined;
    try {
      const session = await getCachedAuthSession();
      accountEmail = session?.user?.email ?? undefined;
    } catch (err) {
      console.warn("[SettingsPage SSR]:", err);
    }
    return <StatementSheet kind={kind} accountEmail={accountEmail} />;
  }

  if (isPinFlow(section)) return <PinFlow name={section} />;

  // Every section has a screen now; the registry is exhaustive.
  notFound();
}
