import { z } from "zod";

type Settings = Record<string, string | undefined>;

export function mailProvider(env: Settings = process.env) {
  return env.EMAIL_PROVIDER?.trim() || "resend";
}

function useSmtpNames(env: Settings) {
  // Keep each username and password together and never route other SMTP secrets to Google.
  return mailProvider(env) === "gmail" &&
    !env.GMAIL_USER?.trim() && !env.GMAIL_APP_PASSWORD?.trim() &&
    Boolean(env.SMTP_HOST || env.SMTP_USER || env.SMTP_PASSWORD);
}

export function gmailCredentials(env: Settings = process.env) {
  if (useSmtpNames(env)) {
    if (env.SMTP_HOST?.trim().toLowerCase() !== "smtp.gmail.com")
      return { user: "", pass: "" };
    return {
      user: env.SMTP_USER?.trim() || "",
      pass: env.SMTP_PASSWORD?.replaceAll(" ", "") || "",
    };
  }
  return {
    user: env.GMAIL_USER?.trim() || "",
    pass: env.GMAIL_APP_PASSWORD?.replaceAll(" ", "") || "",
  };
}

export function mailConfigurationErrors(env: Settings): string[] {
  const errors: string[] = [];
  switch (mailProvider(env)) {
    case "gmail": {
      const smtp = useSmtpNames(env);
      if (smtp && env.SMTP_HOST?.trim().toLowerCase() !== "smtp.gmail.com")
        return ["SMTP_HOST"];
      const { user, pass } = gmailCredentials(env);
      if (!z.email().safeParse(user).success || !/@gmail\.com$/i.test(user))
        errors.push(smtp ? "SMTP_USER" : "GMAIL_USER");
      if (!/^[a-z0-9]{16}$/i.test(pass)) errors.push(smtp ? "SMTP_PASSWORD" : "GMAIL_APP_PASSWORD");
      break;
    }
    case "resend": {
      const from = env.RESEND_FROM?.trim() || "";
      const address = from.match(/<([^<>]+)>$/)?.[1] || from;
      if (!env.RESEND_API_KEY?.trim()) errors.push("RESEND_API_KEY");
      if (/[\r\n]/.test(from) || !z.email().safeParse(address).success ||
          /@(gmail|googlemail)\.com$/i.test(address))
        errors.push("RESEND_FROM");
      break;
    }
    default:
      errors.push("EMAIL_PROVIDER");
  }
  return errors;
}
