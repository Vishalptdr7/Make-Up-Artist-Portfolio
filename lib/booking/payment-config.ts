import { studioOrigins } from "../runtime/hosting";
import { razorpayEnabled, validateConfiguration } from "../runtime/config";

/** Return only a public capability flag to the page. Merchant credentials stay on the server. */
export function getPaymentMode(): "preview" | "test" | "live" | "unavailable" {
  const mode = validateConfiguration();
  if (mode === "preview") return "preview";
  if (!razorpayEnabled()) return "unavailable";
  const id = process.env.RAZORPAY_KEY_ID || "";
  if (
    !studioOrigins().app ||
    (process.env.PORTAL_DELIVERY_SECRET?.length || 0) < 32
  )
    return "unavailable";
  if (mode === "development" && id.startsWith("rzp_test_")) return "test";
  if (mode === "production" && id.startsWith("rzp_live_")) return "live";
  return "unavailable";
}
