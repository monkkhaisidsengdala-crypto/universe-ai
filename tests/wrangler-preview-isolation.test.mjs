import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Worker preview configuration never reuses the production D1 database", async () => {
  const raw = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const config = JSON.parse(raw);

  assert.ok(config.previews && typeof config.previews === "object" && !Array.isArray(config.previews),
    "Wrangler previews configuration must be explicit");

  const productionIds = new Set(
    (config.d1_databases || []).map(binding => binding.database_id).filter(Boolean)
  );
  const previewBindings = config.previews.d1_databases || [];

  for (const binding of previewBindings) {
    assert.ok(binding.database_id, "Every preview D1 binding must declare its own database_id");
    assert.ok(!productionIds.has(binding.database_id),
      "Worker previews must never share a production D1 database");
  }
});
