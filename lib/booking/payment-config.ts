import { validateConfiguration } from "../runtime/config";

/** Return only a public capability flag to the page. Merchant credentials stay on the server. */
export function getPaymentMode(): "preview" | "test" | "live" | "unavailable" {
  const mode = validateConfiguration();
  if (mode === "preview") return "preview";
  const id = process.env.RAZORPAY_KEY_ID || "";
  if (
    !process.env.RAZORPAY_KEY_SECRET ||
    !process.env.RAZORPAY_WEBHOOK_SECRET ||
    !process.env.APP_URL ||
    (process.env.PORTAL_DELIVERY_SECRET?.length || 0) < 32
  )
    return "unavailable";
  if (mode === "development" && id.startsWith("rzp_test_")) return "test";
  if (mode === "production" && id.startsWith("rzp_live_")) return "live";
  return "unavailable";
}
