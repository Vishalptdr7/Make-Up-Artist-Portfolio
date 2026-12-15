import { studioMode } from "../runtime/config";
import { checkDatabaseReadiness } from "../runtime/readiness";
import { openPool } from "./pool";

// Readiness is checked before production data access, not when Next starts.
// A failed probe leaves the runtime able to report 503 and retry on a later request.
export async function connectDB() {
  if (studioMode() === "production") await checkDatabaseReadiness();
  return openPool();
}
