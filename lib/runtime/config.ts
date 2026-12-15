import { clientIpHeader, onNetlify, studioOrigins } from "./hosting";
import { mailConfigurationErrors, mailProvider } from "./mail-settings";
import { createPrivateKey } from "node:crypto";
import { z } from "zod";
import { invalidWhatsAppFields, WHATSAPP_ENV_KEYS } from "../integrations/whatsapp";

export type StudioMode = "preview" | "development" | "production";
type Environment = Record<string, string | undefined>;

export class StudioConfigurationError extends Error {
  readonly status = 503;
  constructor(fields: string[]) {
    super(
      "Check studio configuration for " + [...new Set(fields)].join(", ") + ".",
    );
    this.name = "StudioConfigurationError";
  }
}

export function studioMode(env: Environment = process.env): StudioMode {
  const mode = env.STUDIO_MODE;
  // A development .env import must never switch a hosted site to local storage or test payments.
  if (onNetlify(env) && (!mode || mode === "development")) return "production";
  if (mode === "preview" || mode === "development" || mode === "production")
    return mode;
  if (mode) throw new StudioConfigurationError(["STUDIO_MODE"]);
  if (env.NODE_ENV === "production") return "production";
  return env.MONGODB_URI ? "development" : "preview";
}

const razorpay = [
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
];
const cloudinary = [
  "CLOUDINARY_CLOUD_NAME",
  "NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];
const storage = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
];

// A deployment must explicitly opt in. Imported credentials alone never enable a provider.
export function razorpayEnabled(env: Environment = process.env) {
  return env.RAZORPAY_ENABLED === "true" && razorpay.every((key) => !!env[key]?.trim());
}

export function privateStorageEnabled(env: Environment = process.env) {
  return env.R2_ENABLED === "true" && storage.every((key) => !!env[key]?.trim());
}

const calendar = [
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_PRIVATE_KEY",
  "GOOGLE_CALENDAR_ID",
];
const instagram = ["INSTAGRAM_ACCESS_TOKEN", "INSTAGRAM_ACCOUNT_ID"];
const secrets = ["BETTER_AUTH_SECRET", "PORTAL_DELIVERY_SECRET", "CRON_SECRET"];
const emailAddress = z.email();

export function canonicalOrigin(value: string | undefined, secure: boolean) {
  if (!value) return undefined;
  try {
    const u = new URL(value);
    if (
      secure
        ? u.protocol !== "https:"
        : !["http:", "https:"].includes(u.protocol)
    )
      return undefined;
    if (u.username || u.password || u.search || u.hash || u.pathname !== "/")
      return undefined;
    const hostname = u.hostname.toLowerCase().replace(/\.$/, "");
    if (secure && (
      hostname === "localhost" || hostname.endsWith(".localhost") ||
      /^127\.\d+\.\d+\.\d+$/.test(hostname) || hostname === "[::1]" ||
      hostname === "0.0.0.0" || hostname === "[::]"
    )) return undefined;
    return u.origin;
  } catch {
    return undefined;
  }
}

export function validateConfiguration(
  env: Environment = process.env,
  productionOnly = false,
): StudioMode {
  const mode =
    productionOnly && !env.STUDIO_MODE ? "production" : studioMode(env);
  const invalid: string[] = [];
  if (onNetlify(env)) {
    const { app, auth } = studioOrigins(env);
    env = { ...env, APP_URL: app, BETTER_AUTH_URL: auth, TRUSTED_IP_HEADER: clientIpHeader(env) };
    if (mode === "production" && !canonicalOrigin(env.URL, true)) invalid.push("URL");
  }
  if (productionOnly && mode !== "production") invalid.push("STUDIO_MODE");
  const present = (name: string) => Boolean(env[name]?.trim());
  const requireFields = (names: string[]) => {
    invalid.push(...names.filter((name) => !present(name)));
  };
  for (const flag of ["RAZORPAY_ENABLED", "R2_ENABLED", "INSTAGRAM_SYNC_ENABLED"]) {
    if (env[flag] && env[flag] !== "true" && env[flag] !== "false") invalid.push(flag);
  }
  if (mode === "preview" && !productionOnly) {
    // Preview cannot send provider requests or write through either database client.
    const privateSettings = [
      "MONGODB_URI",
      ...razorpay,
      "CLOUDINARY_API_SECRET",
      "R2_SECRET_ACCESS_KEY",
      "GOOGLE_PRIVATE_KEY",
      "RESEND_API_KEY",
      "GMAIL_APP_PASSWORD",
      "SMTP_PASSWORD",
      "INSTAGRAM_ACCESS_TOKEN",
      "WHATSAPP_ACCESS_TOKEN",
    ];
    invalid.push(...privateSettings.filter(present));
    if (env.RAZORPAY_ENABLED === "true") invalid.push("RAZORPAY_ENABLED");
    if (env.R2_ENABLED === "true") invalid.push("R2_ENABLED");
    if (env.INSTAGRAM_SYNC_ENABLED === "true") invalid.push("INSTAGRAM_SYNC_ENABLED");
  } else {
    const someSenderSettings = WHATSAPP_ENV_KEYS.some(
      (key) => key !== "WHATSAPP_ARTIST_NUMBER" && present(key),
    );
    const production = productionOnly || mode === "production";
    if (production || mailProvider(env) !== "resend")
      invalid.push(...mailConfigurationErrors(env));
    if (someSenderSettings) {
      invalid.push(...invalidWhatsAppFields(env));
    } else if (production || present("WHATSAPP_ARTIST_NUMBER")) {
      invalid.push(...invalidWhatsAppFields(env).filter((key) => key === "WHATSAPP_ARTIST_NUMBER"));
    }
    if (!/^mongodb(?:\+srv)?:\/\/[^\s<>]+$/i.test(env.MONGODB_URI || ""))
      invalid.push("MONGODB_URI");
    try {
      new Intl.DateTimeFormat("en", {
        timeZone: env.STUDIO_TIMEZONE || "Asia/Kolkata",
      });
    } catch {
      invalid.push("STUDIO_TIMEZONE");
    }
    if (env.INSTAGRAM_SYNC_ENABLED === "true") requireFields(instagram);
    if (env.R2_ENABLED === "true") {
      requireFields(storage);
      if (!/^[a-f0-9]{32}$/i.test(env.R2_ACCOUNT_ID || ""))
        invalid.push("R2_ACCOUNT_ID");
    }
    if (production) {
      requireFields([
        "ADMIN_EMAIL",
        "APP_URL",
        "BETTER_AUTH_URL",
        "TRUSTED_IP_HEADER",
        ...secrets,
        ...cloudinary,
        ...calendar,
      ]);
      const origin = canonicalOrigin(env.APP_URL, true);
      if (!origin) invalid.push("APP_URL");
      if (!origin || origin !== canonicalOrigin(env.BETTER_AUTH_URL, true))
        invalid.push("BETTER_AUTH_URL");
      if (onNetlify(env) && env.NETLIFY_SCHEDULER_SITE_ID &&
          env.NETLIFY_SCHEDULER_SITE_ID === env.SITE_ID && origin !== canonicalOrigin(env.URL, true))
        invalid.push("APP_URL", "URL");
      if (!emailAddress.safeParse(env.ADMIN_EMAIL).success)
        invalid.push("ADMIN_EMAIL");
      const ipHeader = env.TRUSTED_IP_HEADER || "";
      if (!/^[A-Za-z0-9-]+$/.test(ipHeader) || ipHeader.toLowerCase() === "your-hosts-trusted-ip-header")
        invalid.push("TRUSTED_IP_HEADER");
      for (const key of secrets) {
        const value = env[key] || "";
        if (
          value.trim().length < 32 ||
          secrets.some((other) => other !== key && env[other] === value)
        )
          invalid.push(key);
      }
      if (env.RAZORPAY_ENABLED === "true") {
        requireFields(razorpay);
        if (!/^rzp_live_[a-zA-Z0-9]+$/.test(env.RAZORPAY_KEY_ID || ""))
          invalid.push("RAZORPAY_KEY_ID");
      }
      if (env.CLOUDINARY_CLOUD_NAME !== env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME)
        invalid.push("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME");
      if (!emailAddress.safeParse(env.GOOGLE_SERVICE_ACCOUNT_EMAIL).success)
        invalid.push("GOOGLE_SERVICE_ACCOUNT_EMAIL");
      try {
        if (
          createPrivateKey((env.GOOGLE_PRIVATE_KEY || "").replace(/\\n/g, "\n"))
            .asymmetricKeyType !== "rsa"
        )
          invalid.push("GOOGLE_PRIVATE_KEY");
      } catch {
        invalid.push("GOOGLE_PRIVATE_KEY");
      }
    } else if (env.RAZORPAY_ENABLED === "true") {
      requireFields([...razorpay, "APP_URL", "PORTAL_DELIVERY_SECRET"]);
      if (!/^rzp_test_[a-zA-Z0-9]+$/.test(env.RAZORPAY_KEY_ID || ""))
        invalid.push("RAZORPAY_KEY_ID");
      if (!canonicalOrigin(env.APP_URL, false)) invalid.push("APP_URL");
      if ((env.PORTAL_DELIVERY_SECRET?.length || 0) < 32)
        invalid.push("PORTAL_DELIVERY_SECRET");
    }
  }
  if (invalid.length) throw new StudioConfigurationError(invalid);
  return mode;
}
