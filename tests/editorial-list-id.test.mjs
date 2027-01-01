import test from "node:test";
import assert from "node:assert/strict";
import { isEditorialListId } from "../lib/data/editorial-list-id.ts";

test("editorial list IDs accept the database's canonical UUIDs", () => {
  assert.ok(isEditorialListId("2fe522e6-43d4-48b9-9b48-867c2ec6adcd"));
  assert.ok(isEditorialListId("A0B1C2D3-ABCD-0123-4567-ABCDEF012345"));
});
test("editorial list IDs reject numeric movie IDs and invalid route inputs", () => {
  for (const value of ["123", 123, "", null, undefined, "../admin", "2fe522e6-43d4-48b9-9b48-867c2ec6adcd/"]) {
    assert.equal(isEditorialListId(value), false);
  }
});
