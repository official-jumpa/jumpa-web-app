import { betterAuth } from "better-auth";
import { createAuthMiddleware, APIError } from "better-auth/api";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { emailOTP } from "better-auth/plugins";
import { cookies } from "next/headers";
import { connectDB, getDb } from "./db";
import { sendOtpEmail } from "./email-otp-mail";
import { environment } from "./environment";
import { generateId } from "./schema-ids";
import {
  normalizeEmail,
  hasPlusAlias,
  isEmailBlacklisted,
} from "./utils/email-policy";
import {
  DISPOSABLE_EMAIL_ERROR_MESSAGE,
  isDisposableEmail,
} from "./utils/disposable-email";

import { generateUniqueReferralCode, ensureUserJumpaFields } from "./user-profile";
import { User } from "@/models/User";
import { normalizeReferralCode } from "@/lib/referrals/rules";
import { Referral } from "@/models/Referral";
import { Wallet } from "@/models/Wallet";

import { detectRequestLocation, detectUserCountry } from "./location";
import { recordUserActivity, shouldSendNotification } from "./functions/userFunctions";
import { createNotification } from "./functions/notificationFunctions";
import { captureRequestAuditContext } from "./audit/request-context";
import { recordUserDevice } from "./functions/deviceFunctions";
import { formatSignInDescription, parseUserAgent } from "./user-agent";
import { sendLoginAlertEmail } from "./email-notifications";
import { syncWalletInboundDeposits } from "./functions/depositSyncFunctions";

await connectDB();

export const auth = betterAuth({
  baseURL: environment.BETTER_AUTH_URL || environment.AUTH_URL,
  database: mongodbAdapter(getDb()),
  user: {
    additionalFields: {
      status: {
        type: "string",
        required: false,
        defaultValue: "active",
      },
      country: {
        type: "string",
        required: false,
      },
      jumpaTag: {
        type: "string",
        required: false,
      },
      referralCode: {
        type: "string",
        required: false,
      },
      referredBy: {
        type: "string",
        required: false,
      },
      nickname: {
        type: "string",
        required: false,
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // Normalize and validate email for any incoming auth endpoints
      if (ctx.body && typeof ctx.body === "object" && "email" in ctx.body) {
        const raw = (ctx.body as Record<string, any>).email;
        if (typeof raw === "string" && raw.trim()) {
          const trimmed = raw.trim();

          if (isEmailBlacklisted(trimmed)) {
            throw new APIError("FORBIDDEN", {
              message: "This account has been suspended",
            });
          }

          if (hasPlusAlias(trimmed)) {
            throw new APIError("BAD_REQUEST", {
              message: "Email aliases are not allowed.",
            });
          }

          if (isDisposableEmail(trimmed)) {
            throw new APIError("BAD_REQUEST", {
              message: DISPOSABLE_EMAIL_ERROR_MESSAGE,
            });
          }

          (ctx.body as Record<string, any>).email = normalizeEmail(trimmed);
        }
      }
    }),
  },
  databaseHooks: {
    session: {
      create: {
        after: async (session) => {
          try {
            const userId = session.userId;

            // Resolve & persist login location ("City, Country") on the session doc without blocking login
            void (async () => {
              try {
                const location = await detectRequestLocation(session.ipAddress);
                if (location) {
                  await getDb()
                    .collection("session")
                    .updateOne(
                      { _id: session.id as any },
                      { $set: { location } },
                    );
                }
              } catch {
                // Non-critical; GET /api/auth/sessions has a lazy fallback.
              }
            })();

            const wallet = await Wallet.findOne({ userId });

            await User.updateOne(
              { _id: userId },
              {
                $set: {
                  lastLoginAt: new Date(),
                  ...(wallet ? { activeWalletId: wallet._id } : {}),
                },
              },
            );

            await ensureUserJumpaFields(userId);

            // 1. Capture audit context, record in UserActivityLog & upsert UserDevice registry
            const loginAudit = await captureRequestAuditContext({
              sessionId: session.id,
              ipOverride: session.ipAddress || undefined,
              userAgentOverride: session.userAgent || undefined,
            });
            await recordUserActivity({
              userId,
              action: "USER_LOGIN",
              ipAddress: loginAudit.ip || session.ipAddress || undefined,
              userAgent: loginAudit.device?.userAgent || session.userAgent || undefined,
              deviceId: loginAudit.device?.id || undefined,
              location: loginAudit.location?.label || undefined,
              details: { sessionId: session.id },
            });
            recordUserDevice(userId, loginAudit, {
              trigger: "login",
            }).catch(() => {});

            // 1b. Check for inbound external deposits received while user was away
            if (wallet) {
              syncWalletInboundDeposits(wallet as any).catch((err) =>
                console.warn("[Login Sync] Err:", err),
              );
            }

            // 2. Create in-app activity notification
            const loginBody = formatSignInDescription(
              session.userAgent || undefined,
              new Date(),
            );
            await createNotification({
              userId,
              tab: "activities",
              type: "LOGIN",
              title: "New Sign-in",
              body: loginBody,
              metadata: {
                sessionId: session.id,
                userAgent: session.userAgent || undefined,
              },
              link: "/profile/settings?section=devices",
            });

            // 3. Dispatch security email alert if allowed by user preference
            const allowEmail = await shouldSendNotification(userId, "LOGIN");
            if (allowEmail) {
              const userRecord = await User.findById(userId).lean();
              if (userRecord?.email) {
                const { deviceLabel, browser, os } = parseUserAgent(
                  session.userAgent || undefined,
                );
                const appUrl =
                  process.env.NEXT_PUBLIC_APP_URL || "https://usejumpa.com";
                sendLoginAlertEmail(userRecord.email, {
                  customerName: userRecord.name || "Jumpa User",
                  email: userRecord.email,
                  device: deviceLabel,
                  browser,
                  os,
                  ipAddress: session.ipAddress || undefined,
                  manageDevicesUrl: `${appUrl}/profile/settings?section=devices`,
                  time: new Date(),
                }).catch((err) =>
                  console.warn(`[Auth Hook] Failed to send login alert email to ${userRecord?.email || "unknown"}:`, err),
                );
              }
            }
          } catch (e) {
            console.error("[Auth Hook] Failed in session.create.after:", e);
          }
        },
      },
    },
    user: {
      create: {
        before: async (user) => {
          const rawEmail = user.email || "";
          if (hasPlusAlias(rawEmail)) {
            throw new APIError("BAD_REQUEST", {
              message: "Email aliases are not allowed.",
            });
          }

          if (isDisposableEmail(rawEmail)) {
            throw new APIError("BAD_REQUEST", {
              message: DISPOSABLE_EMAIL_ERROR_MESSAGE,
            });
          }

          const referralCode = await generateUniqueReferralCode();
          const country = await detectUserCountry();
          const rawTag = (user as any).jumpaTag;
          const tag =
            rawTag && typeof rawTag === "string" && rawTag.trim()
              ? rawTag.toLowerCase().trim()
              : undefined;

          const email = user.email ? normalizeEmail(user.email) : user.email;

          let referredBy = normalizeReferralCode((user as any).referredBy);
          if (!referredBy) {
            try {
              const cookieStore = await cookies();
              referredBy = normalizeReferralCode(cookieStore.get("jumpa_ref")?.value);
            } catch {
              // cookies() may throw in non-request contexts; ignore
            }
          }

          return {
            data: {
              ...user,
              email,
              status: (user as any).status || "active",
              country: (user as any).country || country,
              ...(tag ? { jumpaTag: tag } : {}),
              referralCode: (user as any).referralCode || referralCode,
              ...(referredBy ? { referredBy } : {}),
            },
          };
        },
        after: async (user) => {
          const referrerCode = normalizeReferralCode((user as any).referredBy);
          if (referrerCode) {
            try {
              const referrer = await User.findOne(
                { referralCode: referrerCode },
                "_id",
              ).lean();
              if (referrer && referrer._id !== user.id) {
                await Referral.create({
                  referrerId: referrer._id,
                  referrerCode,
                  referredUserId: user.id,
                  status: "joined",
                });
              }
            } catch (e) {
              console.error("[Auth Hook] Failed to record referral:", e);
            }
          }
        },
      },
    },
  },
  advanced: {
    database: {
      generateId: ({ model }: { model: string }) => {
        const map: Record<string, "user" | "sess" | "acct" | "vrfy"> = {
          user: "user",
          session: "sess",
          account: "acct",
          verification: "vrfy",
        };
        return generateId(map[model] ?? "user");
      },
    },
  },
  socialProviders: {
    google: {
      clientId: environment.GOOGLE_CLIENT_ID,
      clientSecret: environment.GOOGLE_CLIENT_SECRET,
      mapProfileToUser: (profile) => ({
        email: profile.email ? normalizeEmail(profile.email) : profile.email,
      }),
    },
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 600, // 10 minutes
      async sendVerificationOTP({ email, otp, type }) {
        await sendOtpEmail(email, otp);
      },
    }),
  ],
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // 5 minutes
    },
  },
});
