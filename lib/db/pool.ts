import mongoose from "mongoose";

// Each warm instance reuses its client. Allow the driver to recover a transient
// topology outage without opening competing pools or replaying a write.
const state = globalThis as typeof globalThis & {
  atelierDb?: Promise<typeof mongoose>;
};

export const poolOptions = {
  maxPoolSize: 10,
  minPoolSize: 0,
  maxIdleTimeMS: 60_000,
  serverSelectionTimeoutMS: 8_000,
  connectTimeoutMS: 7_000,
  waitQueueTimeoutMS: 8_000,
};

export function openPool(): Promise<typeof mongoose> {
  if (state.atelierDb) return state.atelierDb;
  const uri = process.env.MONGODB_URI;
  if (!uri) return Promise.reject(new Error("MongoDB is not configured."));
  mongoose.set("bufferTimeoutMS", 8_000);
  const pending = mongoose.connect(uri, {
    ...poolOptions,
    dbName: process.env.MONGODB_DB || undefined,
    // On a reopened connection, Mongoose initializes models before the new
    // driver is ready. Bound that wait instead of using the closed client.
    bufferCommands: true,
    autoIndex: true,
  });
  state.atelierDb = pending;
  const release = () => {
    if (state.atelierDb === pending) delete state.atelierDb;
  };
  // Disconnection on a topology change is recoverable. Only a failed initial
  // connection or an intentionally closed client should be replaced.
  pending.then(() => { mongoose.connection.once("close", release); }, release);
  return pending;
}
