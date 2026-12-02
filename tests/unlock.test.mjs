import assert from "node:assert/strict";
import { test } from "node:test";

import { FREE, isBlocked, limitOf } from "../lib/unlock.ts";

test("무료는 인연 3명·순간 3개, 넷째를 추가할 때부터 막는다", () => {
  assert.deepEqual(FREE, { people: 3, moments: 3 });
  assert.equal(isBlocked("people", 2, false, true), false);
  assert.equal(isBlocked("people", 3, false, true), true);
  assert.equal(isBlocked("moments", 3, false, true), true);
  // 이미 넘게 적은 사람도 추가만 막힌다(기록은 그대로).
  assert.equal(isBlocked("people", 7, false, true), true);
});

test("결제했거나 제한을 꺼 두면 막지 않는다", () => {
  assert.equal(isBlocked("people", 10, true, true), false);
  assert.equal(isBlocked("people", 10, false, false), false);
});

test("웹에서는 기기에 써 둔 구매 표시를 믿지 않는다", async () => {
  const { unlockedNow } = await import("../lib/unlock.ts");
  globalThis.localStorage = { getItem: () => "1", setItem() {}, removeItem() {} };
  assert.equal(unlockedNow(), false);
});

test("웹 체험판은 결제·제한 스위치와 상관없이 인연 1명·순간 1개까지", () => {
  for (const kind of ["people", "moments"]) {
    assert.equal(limitOf(kind, true), 1);
    assert.equal(isBlocked(kind, 0, false, false, true), false);
    assert.equal(isBlocked(kind, 1, false, false, true), true);
    assert.equal(isBlocked(kind, 5, true, true, true), true);
    // 앱(체험판 아님)은 그대로 3개.
    assert.equal(limitOf(kind, false), 3);
    assert.equal(isBlocked(kind, 1, false, true, false), false);
  }
});
