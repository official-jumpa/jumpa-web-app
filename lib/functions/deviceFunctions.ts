import {
  resolveIpGeoDetails,
  type TransactionAuditContext,
} from "@/lib/audit/request-context";
import { connectDB } from "@/lib/db";
import { type IUserDevice, UserDevice } from "@/models/UserDevice";

export interface DeviceRecordResult {
  device: IUserDevice | null;
  isNewDevice: boolean;
  isNewCountry: boolean;
}

/**
 * Upserts a user's device in the UserDevice registry and checks for security anomalies
 * (unseen deviceId or unseen countryCode for an existing user).
 *
 * Designed to be called asynchronously (non-blocking) on login and user-initiated transactions.
 */
export async function recordUserDevice(
  userId: string,
  audit: TransactionAuditContext,
  context: {
    trigger: "login" | "transaction";
    txId?: string;
  },
): Promise<DeviceRecordResult> {
  if (!userId || audit.source !== "user_request") {
    return { device: null, isNewDevice: false, isNewCountry: false };
  }

  // Prefer persistent jumpa_device_id; fall back to deterministic UA fingerprint if cookie missing
  const deviceId =
    audit.device?.id ||
    (audit.device?.os || audit.device?.browser
      ? `ua:${audit.device?.os || "unknown"}:${audit.device?.browser || "unknown"}:${audit.device?.type || "unknown"}`
      : null);

  if (!deviceId) {
    return { device: null, isNewDevice: false, isNewCountry: false };
  }

  await connectDB();

  // If location was pending enrichment (non-edge host + cold Redis), resolve it now (also warms Redis for subsequent tx)
  let locationLabel = audit.location?.label || null;
  let countryCode = audit.location?.countryCode || null;
  if (
    !countryCode &&
    audit.ip &&
    audit.location?.provider === "pending_enrichment"
  ) {
    const resolved = await resolveIpGeoDetails(audit.ip).catch(() => null);
    if (resolved) {
      locationLabel = resolved.label;
      countryCode = resolved.countryCode;
    }
  }

  const now = audit.capturedAt || new Date();
  const [existingDevice, priorDeviceCount] = await Promise.all([
    UserDevice.findOne({ userId, deviceId }).lean<IUserDevice | null>(),
    UserDevice.countDocuments({ userId }),
  ]);

  const isNewDevice = !existingDevice && priorDeviceCount > 0;
  const isNewCountry = Boolean(
    existingDevice &&
      countryCode &&
      existingDevice.seenCountries.length > 0 &&
      !existingDevice.seenCountries.includes(countryCode),
  );

  const updateOps: Record<string, any> = {
    $set: {
      label: audit.device?.label || existingDevice?.label || null,
      type: audit.device?.type || existingDevice?.type || "unknown",
      os: audit.device?.os || existingDevice?.os || null,
      browser: audit.device?.browser || existingDevice?.browser || null,
      userAgent: audit.device?.userAgent || existingDevice?.userAgent || null,
      surface: audit.device?.surface || existingDevice?.surface || "unknown",
      timezone: audit.device?.timezone || existingDevice?.timezone || null,
      lastSeenAt: now,
      lastIp: audit.ip || existingDevice?.lastIp || null,
      ...(locationLabel ? { lastLocation: locationLabel } : {}),
      ...(countryCode ? { lastCountryCode: countryCode } : {}),
    },
    $setOnInsert: {
      userId,
      deviceId,
      firstSeenAt: now,
      trusted: !isNewDevice,
    },
  };

  if (countryCode) {
    updateOps.$addToSet = { seenCountries: countryCode };
  }

  const device = await UserDevice.findOneAndUpdate(
    { userId, deviceId },
    updateOps,
    { upsert: true, returnDocument: "after" },
  ).lean<IUserDevice | null>();

  // Server-only warning on unseen device or country mismatch (no user-facing notification)
  if (isNewDevice || isNewCountry) {
    console.warn(
      "[DeviceAudit] Anomaly detected:",
      JSON.stringify({
        userId,
        trigger: context.trigger,
        txId: context.txId ?? null,
        deviceId,
        deviceLabel: audit.device?.label ?? null,
        ip: audit.ip ?? null,
        location: locationLabel,
        countryCode,
        isNewDevice,
        isNewCountry,
        previousCountries: existingDevice?.seenCountries ?? [],
      }),
    );
  }

  return { device, isNewDevice, isNewCountry };
}
