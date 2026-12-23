import mongoose, { type Model, Schema } from "mongoose";
import { generateId } from "@/lib/schema-ids";

export interface IUserDevice {
  _id: string;
  userId: string;
  deviceId: string;
  label?: string | null;
  type?: "mobile" | "tablet" | "desktop" | "unknown";
  os?: string | null;
  browser?: string | null;
  userAgent?: string | null;
  surface?: "pwa" | "web" | "mobile_app" | "unknown";
  timezone?: string | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
  lastIp?: string | null;
  lastLocation?: string | null;
  lastCountryCode?: string | null;
  seenCountries: string[];
  trusted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserDeviceSchema = new Schema<IUserDevice>(
  {
    _id: { type: String, default: () => generateId("dev") },
    userId: { type: String, required: true, index: true },
    deviceId: { type: String, required: true },
    label: { type: String, default: null },
    type: {
      type: String,
      enum: ["mobile", "tablet", "desktop", "unknown"],
      default: "unknown",
    },
    os: { type: String, default: null },
    browser: { type: String, default: null },
    userAgent: { type: String, default: null },
    surface: {
      type: String,
      enum: ["pwa", "web", "mobile_app", "unknown"],
      default: "unknown",
    },
    timezone: { type: String, default: null },
    firstSeenAt: { type: Date, default: Date.now },
    lastSeenAt: { type: Date, default: Date.now },
    lastIp: { type: String, default: null },
    lastLocation: { type: String, default: null },
    lastCountryCode: { type: String, default: null },
    seenCountries: { type: [String], default: [] },
    trusted: { type: Boolean, default: true },
  },
  { timestamps: true, _id: false },
);

UserDeviceSchema.index({ userId: 1, deviceId: 1 }, { unique: true });
UserDeviceSchema.index({ userId: 1, lastSeenAt: -1 });

export const UserDevice: Model<IUserDevice> =
  mongoose.models.UserDevice ||
  mongoose.model<IUserDevice>("UserDevice", UserDeviceSchema);
