import { test } from "node:test";
import assert from "node:assert/strict";
import { LamportClock } from "./lamport";

test("tick incrementa 1 a cada evento", () => {
  const c = new LamportClock();
  assert.equal(c.tick(), 1);
  assert.equal(c.tick(), 2);
});

test("onReceive aplica max(L, Lm) + 1", () => {
  const c = new LamportClock();
  c.tick(); // L = 1
  assert.equal(c.onReceive(4), 5); // max(1, 4) + 1
  assert.equal(c.onReceive(2), 6); // max(5, 2) + 1
});
