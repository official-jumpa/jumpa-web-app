import disposableDomains from "disposable-email-domains";

/**
 * Additional rotating disposable/temp-mail domains observed in production abuse
 * that may not yet appear in the upstream `disposable-email-domains` package.
 */
const EXTRA_DISPOSABLE_DOMAINS = [
  "matzava.com",
  "newglen.com",
  "bwmyga.com",
  "ruutukf.com",
  "tanpony.com",
  "euploading.com",
  "mail4.uk",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
  "temp-mail.org",
  "tempmail.com",
  "guerrillamail.com",
  "10minutemail.com",
  "mailinator.com",
  "maildrop.cc",
  "sharklasers.com",
  "trashmail.com",
  "getnada.com",
  "mohmal.com",
] as const;

const DISPOSABLE_DOMAIN_SET = new Set<string>([
  ...(disposableDomains as string[]).map((d) => d.toLowerCase().trim()),
  ...EXTRA_DISPOSABLE_DOMAINS,
]);

/**
 * Returns true if the email address uses a known disposable/temporary domain
 * (including subdomains of known disposable domains).
 */
export function isDisposableEmail(rawEmail: string): boolean {
  if (!rawEmail || typeof rawEmail !== "string") return false;
  const trimmed = rawEmail.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf("@");
  if (atIndex === -1 || atIndex === trimmed.length - 1) return false;

  const domain = trimmed.slice(atIndex + 1).replace(/\.+$/, "");
  if (!domain) return false;

  if (DISPOSABLE_DOMAIN_SET.has(domain)) return true;

  // Check parent domains for subdomain tricks (e.g. abc.yopmail.com)
  const parts = domain.split(".");
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join(".");
    if (DISPOSABLE_DOMAIN_SET.has(parent)) return true;
  }

  return false;
}

export const DISPOSABLE_EMAIL_ERROR_MESSAGE =
  "Disposable or temporary email addresses are not allowed. Please use a personal email address.";
