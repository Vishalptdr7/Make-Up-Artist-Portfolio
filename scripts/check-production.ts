import mongoose from "mongoose";
import { loadEnvConfig } from "@next/env";
import { privateStorageEnabled, razorpayEnabled, StudioConfigurationError, validateConfiguration } from "../lib/runtime/config";
import { whatsAppConfigured } from "../lib/integrations/whatsapp";
import {
  checkStudioReadiness,
  StudioReadinessError,
} from "../lib/runtime/readiness";

async function check() {
  // Match next start's file precedence, quoting, and multiline key handling.
  loadEnvConfig(process.cwd(), false);
  validateConfiguration(process.env, true);
  console.log(whatsAppConfigured()
    ? "Automatic WhatsApp alerts configured. Verify delivery in staging."
    : "Manual WhatsApp delivery. Clients must tap Send in WhatsApp after saving their inquiry.");
  if (!razorpayEnabled()) console.log("Online payments are disabled.");
  if (!privateStorageEnabled()) console.log("Private file uploads are disabled.");
  if (process.env.INSTAGRAM_SYNC_ENABLED !== "true")
    console.log("Instagram feed sync is disabled. The public profile link is independent.");
  if (process.env.ADMIN_INITIAL_PASSWORD) {
    console.warn("Omit ADMIN_INITIAL_PASSWORD from the deployed application's environment after owner setup.");
  }
  if (process.argv.includes("--config-only")) {
    console.log("Production settings validated. Database and provider connectivity were not tested.");
  } else {
    await checkStudioReadiness(true, true);
    console.log(
      "Production configuration, MongoDB transactions, indexes and studio pricing rules are ready.",
    );
  }
}

check()
  .catch((error) => {
    console.error(
      error instanceof StudioConfigurationError ||
        error instanceof StudioReadinessError
        ? error.message
        : "Production readiness check failed.",
    );
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
