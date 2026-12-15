import assert from "node:assert/strict";
import test from "node:test";
import { readPageData } from "../lib/db/page-read";

test("page reads recover from Atlas DNS and server selection failures", async () => {
  for (const details of [
    { code: "ENOTFOUND" }, { code: "EAI_AGAIN" },
    { name: "StudioReadinessError" }, { name: "MongoNetworkError" }, { name: "MongoServerSelectionError" },
    { name: "MongooseServerSelectionError" },
  ]) {
    const failure = Object.assign(new Error("unreachable"), details);
    assert.equal(await readPageData(Promise.reject(failure)), undefined);
    assert.equal(await readPageData(Promise.resolve("online")), "online");
  }
});

test("page reads preserve empty results and propagate unrelated failures", async () => {
  assert.equal(await readPageData(Promise.resolve(null)), null);
  const failure = Object.assign(new Error("invalid query"), { code: 123 });
  await assert.rejects(readPageData(Promise.reject(failure)), failure);
});
