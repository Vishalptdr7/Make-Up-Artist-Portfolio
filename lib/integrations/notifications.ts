import { ApiError, requiredEnv } from "../booking/http";

export async function emailClient(
  to: string,
  subject: string,
  text: string,
  idempotencyKey: string,
) {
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
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok)
    throw new ApiError(502, "Confirmation email could not be delivered.");
}
