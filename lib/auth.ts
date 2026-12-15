import { clientIpHeader, studioOrigins } from "./runtime/hosting";
import { emailClient } from "./integrations/notifications";
import { createHash } from "node:crypto";
import { poolOptions } from "./db/pool";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { MongoClient } from "mongodb";

export function isAdminEmail(email: string) {
  return (
    !!process.env.ADMIN_EMAIL &&
    email.trim().toLowerCase() === process.env.ADMIN_EMAIL.trim().toLowerCase()
  );
}

async function sendOwnerReset(email: string, token: string, baseURL: string) {
  if (!isAdminEmail(email)) return;
  const link = new URL("/admin/setup", baseURL);
  if (link.protocol !== "https:" && !(link.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(link.hostname))) {
    throw new Error("The owner reset link needs a secure studio address.");
  }
  link.hash = new URLSearchParams({ token }).toString();
  await emailClient(
    email,
    "Reset your studio owner password",
    [
      "Use this private link within one hour to choose a new studio password.",
      link.href,
      "The link works once. If you did not request it, ignore this email.",
    ].join("\n\n"),
    "owner-reset-" + createHash("sha256").update(token).digest("hex"),
  );
}
const state = globalThis as typeof globalThis & { studioAuthDb?: MongoClient };
export function makeAuth(
  provisioning = false,
  onOwnerSetupToken?: (token: string) => void,
) {
  const uri = process.env.MONGODB_URI;
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = studioOrigins().auth;
  const header = clientIpHeader();
  if (!uri || !baseURL || !secret || secret.length < 32)
    throw new Error(
      "Configure MongoDB, BETTER_AUTH_URL and a 32-character or longer BETTER_AUTH_SECRET.",
    );
  const client = (state.studioAuthDb ??= new MongoClient(uri, { ...poolOptions, maxPoolSize: 4 }));
  return betterAuth({
    appName: "Beauty Atelier",
    secret,
    baseURL,
    database: mongodbAdapter(client.db(process.env.MONGODB_DB || undefined), {
      client,
    }),
    databaseHooks: {
      user: {
        create: {
          before: async (user) => provisioning && isAdminEmail(user.email),
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            const user = await context?.context.internalAdapter.findUserById(
              session.userId,
            );
            return !!user && isAdminEmail(user.email);
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: !provisioning,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 3600,
      sendResetPassword: async ({ user, token }) => {
        if (!isAdminEmail(user.email)) return;
        if (onOwnerSetupToken) return onOwnerSetupToken(token);
        await sendOwnerReset(user.email, token, baseURL);
      },
    },
    session: { expiresIn: 60 * 60 * 12, updateAge: 60 * 60 },
    trustedOrigins: [new URL(baseURL).origin],
    advanced: {
      ipAddress: {
        ipAddressHeaders: header ? [header] : [],
      },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: baseURL.startsWith("https://"),
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 45,
      customRules: {
        "/sign-in/email": { window: 60, max: 6 },
        "/request-password-reset": { window: 300, max: 3 },
        "/change-password": { window: 60, max: 6 },
      },
    },
  });
}
let auth: ReturnType<typeof makeAuth> | undefined;
export function getAuth() {
  return (auth ??= makeAuth());
}
export async function closeAuthClient() {
  await state.studioAuthDb?.close();
  delete state.studioAuthDb;
  auth = undefined;
}
