import mongoose from "mongoose";

const globalDb = globalThis as typeof globalThis & {
  atelierDb?: Promise<typeof mongoose>;
};

export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MongoDB is not configured.");
  if (!globalDb.atelierDb) {
    globalDb.atelierDb = mongoose
      .connect(uri, {
        dbName: process.env.MONGODB_DB || undefined,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 7000,
        bufferCommands: false,
        autoIndex: true,
      })
      .catch((error) => {
        delete globalDb.atelierDb;
        throw error;
      });
  }
  return globalDb.atelierDb;
}
