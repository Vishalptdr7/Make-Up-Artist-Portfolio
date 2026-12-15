import { ApiError, requiredEnv } from "../booking/http";
import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import { z } from "zod";
import { gmailCredentials, mailConfigurationErrors, mailProvider } from "../runtime/mail-settings";

function gmailTransport() {
  if (mailProvider() !== "gmail" || mailConfigurationErrors(process.env).length)
    throw new ApiError(503, "Check the studio Gmail configuration.");
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    auth: gmailCredentials(),
    connectionTimeout: 6000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    dnsTimeout: 5000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

export async function verifyGmailLogin() {
  const transport = gmailTransport();
  try {
    await transport.verify();
  } finally {
    transport.close();
  }
}

export async function emailClient(
  to: string,
  subject: string,
  text: string,
  idempotencyKey: string,
) {
  if (!z.email().safeParse(to).success || /[\r\n]/.test(subject))
    throw new ApiError(400, "Invalid email recipient or subject.");
  if (mailProvider() === "gmail") {
    const transport = gmailTransport();
    try {
      const hash = createHash("sha256").update(idempotencyKey).digest("hex");
      const result = await transport.sendMail({
        from: gmailCredentials().user,
        to: [to],
        subject,
        text,
        messageId: "<" + hash + "@gmail.com>",
      });
      if (result.accepted.length !== 1) throw new Error();
    } catch {
      // Provider diagnostics can contain addresses. Do not persist them in the job.
      throw new ApiError(502, "Studio Gmail could not confirm email acceptance.");
    } finally {
      transport.close();
    }
    return;
  }
  if (mailProvider() !== "resend")
    throw new ApiError(503, "Check the studio email provider.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + requiredEnv("RESEND_API_KEY"),
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({
      from: requiredEnv("RESEND_FROM"),
      to: [to],
      subject,
      text,
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok)
    throw new ApiError(502, "Confirmation email could not be delivered.");
}
