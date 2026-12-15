const connectionErrors = new Set([
  "StudioReadinessError", "MongoNetworkError",
  "MongoNetworkTimeoutError",
  "MongoServerSelectionError",
  "MongooseServerSelectionError",
  "MongoTopologyClosedError",
]);
const networkCodes = new Set([
  "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET",
  "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH",
]);

// Only for page reads. Never substitute demo data or retry a database write.
export async function readPageData<T>(request: Promise<T>): Promise<T | undefined> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof Error && (
      connectionErrors.has(error.name) ||
      ("code" in error && typeof error.code === "string" && networkCodes.has(error.code))
    )) return undefined;
    throw error;
  }
}
