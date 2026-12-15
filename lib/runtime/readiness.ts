import { randomUUID } from "node:crypto";
import { openPool } from "../db/pool";
import {
  AvailabilityBlock,
  Booking,
  Inquiry,
  Outbox,
  Payment,
  RateWindow,
  SiteContent,
} from "../db/models";
import { pricingRulesSchema } from "../booking/validation";
import { validateConfiguration, type StudioMode } from "./config";

export class StudioReadinessError extends Error {
  readonly status = 503;
  constructor(check: string) {
    super("Studio readiness check failed for " + check + ".");
    this.name = "StudioReadinessError";
  }
}

const criticalModels = [
  AvailabilityBlock,
  Booking,
  Inquiry,
  Payment,
  Outbox,
  RateWindow,
] as const;

async function verifyDatabase(mongoose: Awaited<ReturnType<typeof openPool>>) {
  const db = mongoose.connection.db;
  if (!db) throw new StudioReadinessError("database connectivity");
  try {
    const hello = await db.command({ hello: 1 }, { timeoutMS: 4000 });
    if (
      (!hello.setName && hello.msg !== "isdbgrid") ||
      !hello.isWritablePrimary ||
      hello.logicalSessionTimeoutMinutes == null
    ) {
      throw new Error("Transaction-capable primary required.");
    }
  } catch {
    throw new StudioReadinessError("replica topology");
  }

  try {
    await Promise.all(
      criticalModels.map(async (model) => {
        // Model.init is memoized by Mongoose. Listing the actual indexes also catches later drift.
        await model.init();
        const actual = await model.collection
          .listIndexes({ timeoutMS: 4000 })
          .toArray();
        for (const [fields, options] of model.schema.indexes()) {
          if (!options.unique && options.expireAfterSeconds === undefined)
            continue;
          const found = actual.some(
            (idx) =>
              JSON.stringify(idx.key) === JSON.stringify(fields) &&
              Boolean(idx.unique) === Boolean(options.unique) &&
              Boolean(idx.sparse) === Boolean(options.sparse) &&
              idx.expireAfterSeconds === options.expireAfterSeconds &&
              !idx.partialFilterExpression,
          );
          if (!found) throw new Error("Index missing or incompatible.");
        }
      }),
    );
  } catch {
    throw new StudioReadinessError("database indexes");
  }

  const session = await mongoose.startSession();
  try {
    // A rolled-back write verifies a writable transactional session and leaves no probe data.
    session.startTransaction({
      writeConcern: { w: "majority" },
      readPreference: "primary",
    });
    const probes = db.collection<{
      _id: string;
      hits: number;
      expiresAt: Date;
    }>(RateWindow.collection.name);
    await probes.insertOne(
      { _id: "ready-" + randomUUID(), hits: 0, expiresAt: new Date() },
      { session, timeoutMS: 4000 },
    );
    await session.abortTransaction();
  } catch {
    throw new StudioReadinessError("database transactions");
  } finally {
    await session.endSession();
  }
}

type Probe = { pool: ReturnType<typeof openPool>; promise: Promise<void>; until: number };
let cached: Probe | undefined;

export async function checkDatabaseReadiness(
  productionOnly = false,
  force = false,
): Promise<StudioMode> {
  const mode = validateConfiguration(process.env, productionOnly);
  if (mode === "preview") return mode;
  const pool = openPool();
  if (force || !cached || cached.pool !== pool || cached.until <= Date.now()) {
    const probe: Probe = { pool, promise: Promise.resolve(), until: Infinity };
    probe.promise = pool.catch(() => {
      throw new StudioReadinessError("database connectivity");
    }).then(verifyDatabase).then(
      () => {
        probe.until = Date.now() + 60_000;
      },
      (error) => {
        console.error(error instanceof StudioReadinessError ? error.message : "Studio readiness probe failed.");
        probe.until = Date.now() + 2000;
        throw error;
      },
    );
    cached = probe;
  }
  await cached.promise;
  return mode;
}

export async function checkStudioReadiness(productionOnly = false, force = false) {
  const mode = await checkDatabaseReadiness(productionOnly, force);
  if (mode === "production") {
    const document = await SiteContent.findOne({ sectionKey: "pricing_rules" })
      .select("payload").maxTimeMS(4000).lean();
    if (!pricingRulesSchema.safeParse(document?.payload).success)
      throw new StudioReadinessError("studio pricing rules");
  }
  return mode;
}
