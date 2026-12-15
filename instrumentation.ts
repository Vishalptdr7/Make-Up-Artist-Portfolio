export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" &&
      process.env.NEXT_PHASE !== "phase-production-build") {
    // Reject an unsafe configuration before serving traffic. Database readiness
    // runs at first access so a temporary Atlas outage cannot kill the instance.
    const { validateConfiguration } = await import("./lib/runtime/config");
    validateConfiguration();
  }
}
