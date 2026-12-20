import { customAlphabet } from "nanoid";

const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
const nanoid20 = customAlphabet(alphabet, 20); // Idempotency keys
const nanoid16 = customAlphabet(alphabet, 16); // High-volume (deployments, logs, sessions, tx)
const nanoid12 = customAlphabet(alphabet, 12); // Card references
const nanoid8 = customAlphabet(alphabet, 8); // URL-friendly (workspaces, users, wallets)
const nanoid6 = customAlphabet(alphabet, 6); // Referral codes
const nanoidStorage = customAlphabet(alphabet, 24); // For media across the server
const nanoid6Digits  = customAlphabet("0123456789", 6); // 6 numeric digits for tx references
const nanoid6Upper   = customAlphabet("ABCDEFGHIJKLMNOPQRSTUVWXYZ", 6); // 6 uppercase letters for tx references

/**
 * All database and entity IDs.
 * Defines the prefix, random string length, and description for each model
 */
export const SCHEMA_IDS = {
  // ── 8-Character URL-Facing Entities
  user: { prefix: "user", length: 8, description: "User accounts" },
  wall: { prefix: "wall", length: 8, description: "User crypto wallets" },

  // ── 16-Character High-Scale & Sensitive Entities
  chat: { prefix: "chat", length: 16, description: "Chat session logs" },
  msg: { prefix: "msg", length: 16, description: "Chat messages" },
  tx: { prefix: "tx", length: 16, description: "Transactions" },
  tran: { prefix: "tran", length: 16, description: "Transactions" },
  plan: { prefix: "plan", length: 16, description: "Savings plans" },
  refr: { prefix: "refr", length: 16, description: "Referral records" },
  act: { prefix: "act", length: 16, description: "User activity audit logs" },
  ramp: { prefix: "ramp", length: 16, description: "On/off-ramp records" },
  sess: { prefix: "sess", length: 16, description: "Auth sessions" },
  acct: { prefix: "acct", length: 16, description: "OAuth linked accounts" },
  vrfy: { prefix: "vrfy", length: 16, description: "Verification tokens" },
  kyc: { prefix: "kyc", length: 16, description: "KYC verification records" },
  card: { prefix: "card", length: 16, description: "Virtual cards" },
  notif: { prefix: "notif", length: 16, description: "Notifications" },
  benef: { prefix: "benef", length: 16, description: "Transfer beneficiaries" },
  pref: { prefix: "pref", length: 16, description: "User preferences" },
  supt: { prefix: "supt", length: 16, description: "Support chat session logs" },
  wait: { prefix: "wait", length: 16, description: "Waitlist entries" },
  att: { prefix: "att", length: 16, description: "Chat attachments and media" },
  ngn: { prefix: "ngn", length: 16, description: "NGN fiat accounts" },
  bill: { prefix: "bill", length: 16, description: "Airtime and data bill purchases" },
  savtx: { prefix: "savtx", length: 16, description: "Savings transaction history" },
  asave: { prefix: "asave", length: 16, description: "Savings auto-save rules" },
  stmt: { prefix: "stmt", length: 16, description: "Account statement records" },
  gas: { prefix: "gas", length: 16, description: "Sponsored gas top-ups and the fee owed for each" },
  rrwd: { prefix: "rrwd", length: 16, description: "Referral rewards (one per referral and side)" },
  rclm: { prefix: "rclm", length: 16, description: "Referral earnings claims into the Naira balance" },
  ads: { prefix: "ads", length: 8, description: "In-app promo ad events (impression, click, dismiss)" },

  // ── Utility Entities
  cardref: { prefix: "cardref", length: 12, description: "Card references" },
  idem: { prefix: "idem", length: 20, description: "Idempotency keys" },
  nimq: { prefix: "nimq", length: 20, description: "Nimiq Pay mini-app orders" },
  wdref: { prefix: "tx", length: 16, description: "Transaction reference IDs (tx{year}{6digits}{6letters})" },
} as const;

/**
 * Derived type of all valid ID prefixes ('user' | 'wall' | 'chat' | 'msg' | ...)
 */
export type IdPrefix = keyof typeof SCHEMA_IDS;

/**
 * Generates an ID using the schema SSOT config.
 * Automatically chooses random characters depending on the entity type configuration.
 */
export const generateId = (
  prefix: IdPrefix | (string & {}),
  overrideLength?: 8 | 16 | number,
): string => {
  const key = prefix.toLowerCase() as IdPrefix;
  const config = SCHEMA_IDS[key];
  const targetLength = overrideLength ?? config?.length ?? 16;
  const p = config?.prefix ?? prefix.toLowerCase();

  let generator: () => string;
  if (targetLength === 8) generator = nanoid8;
  else if (targetLength === 16) generator = nanoid16;
  else if (targetLength === 6) generator = nanoid6;
  else if (targetLength === 12) generator = nanoid12;
  else if (targetLength === 20) generator = nanoid20;
  else generator = customAlphabet(alphabet, targetLength);

  return `${p}_${generator()}`;
};

/**
 * Returns a validation RegExp for any entity ID prefix.
 * e.g. getIdRegex('user') => /^user_[a-z0-9]{8}$/i
 */
export const getIdRegex = (prefix: IdPrefix): RegExp => {
  const config = SCHEMA_IDS[prefix];
  return new RegExp(`^${config.prefix}_[a-z0-9]{${config.length}}$`, "i");
};

/**
 * Returns a validation RegExp for the unprefixed clean ID slug (e.g. used in URLs /:userId).
 * e.g. getCleanIdRegex('user') => /^[a-z0-9]{8}$/i
 */
export const getCleanIdRegex = (prefix: IdPrefix): RegExp => {
  const config = SCHEMA_IDS[prefix];
  return new RegExp(`^[a-z0-9]{${config.length}}$`, "i");
};

/**
 * Validates whether a given ID string matches the prefix and length defined in SCHEMA_IDS
 */
export const isValidId = (prefix: IdPrefix, id: string): boolean => {
  if (typeof id !== "string") return false;
  return getIdRegex(prefix).test(id);
};

/**
 * Validates whether a given slug string matches the unprefixed ID length defined in SCHEMA_IDS
 */
export const isValidCleanId = (prefix: IdPrefix, slug: string): boolean => {
  if (typeof slug !== "string") return false;
  return getCleanIdRegex(prefix).test(slug);
};

const referralAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const nanoidReferral5 = customAlphabet(referralAlphabet, 5);

/**
 * Generates a clean 6-character uppercase referral code starting with 'R' (e.g. 'R7K9WZ')
 */
export const generateReferralCode = (): string => {
  return `R${nanoidReferral5()}`;
};

/**
 * Generates a clean 6-character uppercase circle invite code starting with 'C' (e.g. 'C7K9WZ')
 */
export const generateCircleInviteCode = (): string => {
  return `C${nanoidReferral5()}`;
};

/**
 * Generates a 12 digit alphanumeric card reference number
 * @returns returns a string in the format cardref_xxxxxxxxxxxx
 */
export const generateCardReference = (): string => {
  return `cardref_${nanoid12()}`;
};

/**
 * Generates an alphanumeric bill payment reference ID (without underscores or hyphens)
 * @returns returns a string in the format billxxxxxxxxxxxxxxxx
 */
export const generateBillReference = (): string => {
  return `bill${nanoid16()}`;
};

/**
 * Generates a 24 digit alphanumeric idempotency key
 * @returns returns a string in the format idem_xxxxxxxxxxxxxxxxxxxx
 */
export const generateIdempotencyKey = (): string => {
  return `idem_${nanoid20()}`;
};

/**
 * Generates a human-readable transaction reference ID. Suitable for withdrawals,
 * transfers, and any operation requiring a traceable external reference.
 * Format: tx{year}{6 random digits}{6 random uppercase letters}
 * Example: tx2026482910KQRTLP
 */
export const generateTransactionReference = (): string => {
  const year = new Date().getFullYear();
  return `tx${year}${nanoid6Digits()}${nanoid6Upper()}`;
};

/**
 * Generates an official account statement reference ID
 * Format: stmt{year}{6 random digits}{6 random uppercase letters}
 * Example: stmt2026482910KQRTLP
 */
export const generateStatementId = (): string => {
  const year = new Date().getFullYear();
  return `stmt${year}${nanoid6Digits()}${nanoid6Upper()}`;
};