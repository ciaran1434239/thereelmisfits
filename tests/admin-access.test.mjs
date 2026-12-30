import test from "node:test";
import assert from "node:assert/strict";
import {
  acceptsAdminRequestOrigin,
  listedAdmin,
  trustedLocalDevelopment,
} from "../lib/admin-access.ts";
test("localhost development shortcut isn't available in production or on a LAN", () => {
  assert.equal(trustedLocalDevelopment("localhost", "development"), true);
  assert.equal(trustedLocalDevelopment("127.0.0.1", "production"), false);
  assert.equal(
    trustedLocalDevelopment("localhost.example.com", "development"),
    false,
  );
  assert.equal(trustedLocalDevelopment("192.168.1.10", "development"), false);
});
test("cross-origin admin API calls fail including GET without origin", () => {
  assert.equal(
    acceptsAdminRequestOrigin(
      "http://localhost:3000",
      "http://localhost:3000",
      "same-origin",
    ),
    true,
  );
  assert.equal(
    acceptsAdminRequestOrigin(
      "https://evil.example",
      "http://localhost:3000",
      null,
    ),
    false,
  );
  assert.equal(
    acceptsAdminRequestOrigin(null, "http://localhost:3000", "cross-site"),
    false,
  );
  assert.equal(
    acceptsAdminRequestOrigin(null, "http://localhost:3000", "same-site"),
    false,
  );
});
test("admin UUID must be explicitly present, not a substring or arbitrary user", () => {
  assert.equal(listedAdmin("a", "b, a ,c"), true);
  assert.equal(listedAdmin("a", "ba"), false);
  assert.equal(listedAdmin("a", ""), false);
  assert.equal(listedAdmin(undefined, "a"), false);
});
test("public review columns do not request audit metadata and match the prepared SQL grant", async () => {
  const { PUBLIC_REVIEW_COLUMNS } =
    await import("../lib/data/public-review-columns.ts");
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync(
    new URL("../supabase/prepare-catalogue-security.sql", import.meta.url),
    "utf8",
  );
  const m = sql.match(/GRANT SELECT\s*\(([\s\S]*?)\) ON public.reviews/);
  assert.ok(m);
  assert.deepEqual(
    m[1]
      .split(",")
      .map((x) => x.trim())
      .sort(),
    PUBLIC_REVIEW_COLUMNS.split(",").sort(),
  );
  assert.equal(PUBLIC_REVIEW_COLUMNS.includes("quality_audit"), false);
  assert.equal(PUBLIC_REVIEW_COLUMNS.includes("is_manual_override"), false);
});
test("local origin uses browser's valid loopback host rather than Next internal alias", async () => {
  const { localAdminOrigin } = await import("../lib/admin-access.ts");
  assert.equal(
    localAdminOrigin("127.0.0.1:3117", "http:", "localhost", "development"),
    "http://127.0.0.1:3117",
  );
  assert.equal(
    localAdminOrigin("localhost:3000", "http:", "127.0.0.1", "development"),
    "http://localhost:3000",
  );
  assert.equal(
    localAdminOrigin("external.example", "http:", "localhost", "development"),
    null,
  );
  assert.equal(
    localAdminOrigin("localhost:3000", "http:", "localhost", "production"),
    null,
  );
});
