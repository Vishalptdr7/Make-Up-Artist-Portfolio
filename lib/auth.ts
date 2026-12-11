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
  const { RESEND_API_KEY, RESEND_FROM } = process.env;
  if (!RESEND_API_KEY || !RESEND_FROM) throw new Error("Reset email is unavailable.");
  const link = new URL("/admin/setup", baseURL);
  if (link.protocol !== "https:" && !(link.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(link.hostname))) {
    throw new Error("The owner reset link needs a secure studio address.");
  }
  link.hash = new URLSearchParams({ token }).toString();
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: RESEND_FROM,
      to: [email],
      subject: "Reset your studio owner password",
      text: [
        "Use this private link within one hour to choose a new studio password.",
        link.href,
        "The link works once. If you did not request it, ignore this email.",
      ].join("\n\n"),
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Reset email could not be sent.");
}
const state = globalThis as typeof globalThis & { studioAuthDb?: MongoClient };
export function makeAuth(
  provisioning = false,
  onOwnerSetupToken?: (token: string) => void,
) {
  const uri = process.env.MONGODB_URI;
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = process.env.BETTER_AUTH_URL;
  if (!uri || !baseURL || !secret || secret.length < 32)
    throw new Error(
      "Configure MongoDB, BETTER_AUTH_URL and a 32-character or longer BETTER_AUTH_SECRET.",
    );
  const client = (state.studioAuthDb ??= new MongoClient(uri, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 8000,
  }));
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
        ipAddressHeaders: process.env.TRUSTED_IP_HEADER
          ? [process.env.TRUSTED_IP_HEADER]
          : [],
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
}
