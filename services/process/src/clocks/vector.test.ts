import { test } from "node:test";
import assert from "node:assert/strict";
import { VectorClock, compare } from "./vector";

test("cenário de 3 processos produz os vetores esperados", () => {
  const p1 = new VectorClock(3, 0);
  const p2 = new VectorClock(3, 1);
  const p3 = new VectorClock(3, 2);

  const a = p1.tick(); // P1 interno
  const b = p1.tick(); // P1 envia m1 (m1 carrega b)
  const c = p2.tick(); // P2 interno
  const d = p2.onReceive(b); // P2 recebe m1
  const e = p2.tick(); // P2 envia m2 (m2 carrega e)
  const f = p3.tick(); // P3 interno
  const g = p3.onReceive(e); // P3 recebe m2

  assert.deepEqual(a, [1, 0, 0]);
  assert.deepEqual(b, [2, 0, 0]);
  assert.deepEqual(c, [0, 1, 0]);
  assert.deepEqual(d, [2, 2, 0]);
  assert.deepEqual(e, [2, 3, 0]);
  assert.deepEqual(f, [0, 0, 1]);
  assert.deepEqual(g, [2, 3, 2]);
});

test("compare identifica causalidade e concorrência", () => {
  assert.equal(compare([1, 0, 0], [2, 3, 2]), "before"); // a -> g
  assert.equal(compare([2, 3, 2], [1, 0, 0]), "after"); // g depois de a
  assert.equal(compare([1, 0, 0], [0, 1, 0]), "concurrent"); // a || c
  assert.equal(compare([0, 0, 1], [2, 3, 0]), "concurrent"); // f || e
  assert.equal(compare([2, 0, 0], [2, 0, 0]), "equal");
});

test("snapshot devolve cópia, não a referência interna", () => {
  const v = new VectorClock(3, 0);
  const s = v.tick();
  s[0] = 99; // mexer na cópia não pode afetar o relógio
  assert.deepEqual(v.snapshot(), [1, 0, 0]);
});
