import { loadEnvConfig } from "@next/env";
import { calendarAccessRole } from "../lib/integrations/calendar";
import { verifyGmailLogin } from "../lib/integrations/notifications";
import { artistWhatsAppNumber } from "../lib/integrations/whatsapp";
import { inquiryDeliveryMode } from "../lib/booking/inquiry-messaging";
import { mailConfigurationErrors, mailProvider } from "../lib/runtime/mail-settings";

function fail(reason: string) {
  process.exitCode = 1;
  console.error("FAIL - " + reason);
}

async function check() {
  loadEnvConfig(process.cwd(), false);
  console.log("Local provider checks only. No emails, messages or calendar changes.");
  const phone = artistWhatsAppNumber();
  if (phone && inquiryDeliveryMode() === "client_chat")
    console.log("WhatsApp manual inquiry recipient ends in " + phone.slice(-4) + ". Verify this destination.");
  else console.warn("Manual inquiry chat is inactive. Check studio mode and WhatsApp settings.");
  try {
    const role = await calendarAccessRole();
    if (role === "owner" || role === "writer")
      console.log("PASS - Calendar reports access to edit private events.");
    else fail("Calendar role " + role + " cannot manage private bookings. Check studio calendar sharing.");
  } catch {
    fail("Check Calendar credentials, calendar ID and network access.");
  }
  const errors = mailConfigurationErrors(process.env);
  if (errors.length) {
    fail("Check " + errors.join(", ") + ". For Gmail use EMAIL_PROVIDER=gmail and a Google app password.");
  } else if (mailProvider() === "gmail") {
    try {
      await verifyGmailLogin();
      console.log("PASS - Gmail SMTP sign-in. Delivery is untested.");
    } catch {
      fail("Gmail sign-in failed. Check the studio account, app password and outbound TLS on port 465.");
    }
  } else {
    console.log("Resend is selected. Sender verification and delivery must be checked in Resend.");
  }
}

check().catch(() => fail("Studio settings could not be loaded."));
