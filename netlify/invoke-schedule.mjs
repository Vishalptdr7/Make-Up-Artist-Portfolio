// This module runs only inside the scheduled functions. No request supplies the
// destination, credentials or job name. Never forward a secret across redirects.
export async function invokeSchedule(job, env = process.env, send = fetch) {
  if (!env.NETLIFY_SCHEDULER_SITE_ID || env.NETLIFY_SCHEDULER_SITE_ID !== env.SITE_ID) return;
  if (job === "instagram-sync" && env.INSTAGRAM_SYNC_ENABLED !== "true") return;
  if ((env.STUDIO_MODE && env.STUDIO_MODE !== "production") || !env.CRON_SECRET || env.CRON_SECRET.length < 32)
    throw new Error("Check the primary site's production scheduler settings.");
  if (!["outbox", "calendar-sync", "instagram-sync"].includes(job))
    throw new Error("Unknown studio schedule.");
  const site = new URL(env.URL);
  if (site.protocol !== "https:" || site.href !== site.origin + "/" ||
      new URL(env.APP_URL || env.URL).href !== site.href)
    throw new Error("The primary Netlify URL must match the studio HTTPS origin.");

  const response = await send(site.origin + "/api/cron/" + job, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.CRON_SECRET },
    redirect: "error",
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
    throw new Error("Studio " + job + " failed (HTTP " + response.status + ").");
  const result = await response.json();
  if (result.deferred > 0 || result.conflicts > 0)
    console.warn("Studio schedule requires attention", job, result.deferred ?? 0, result.conflicts ?? 0);
}
