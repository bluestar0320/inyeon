import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { STORAGE_KEY } from "./helpers";

/*
 * 웹은 체험판이다(lib/storageKey.ts isPilot). 다른 시나리오는 inyeon.e2eFull 표시로 앱처럼 돌고,
 * 여기서만 그 표시 없이 실제 웹 그대로 본다.
 */
test.use({
  storageState: {
    cookies: [],
    origins: [{ origin: "http://localhost:3123", localStorage: [{ name: "inyeon.consent", value: "2026-01-01T00:00:00.000Z" }] }],
  },
});

const OLD_RECORD = {
  version: 1,
  profile: { ageYears: 35, ageAsOf: "2026-01-01", lifeExpectancy: 83, lifeExpectancyManual: false, countryCode: "KR", sex: "unspecified" },
  people: [
    { id: "p1", name: "엄마", relation: "부모님", emoji: "🌷", ageYears: 62, ageAsOf: "2026-01-01", lifeExpectancy: 85, lifeExpectancyManual: false, countryCode: "KR", sex: "unspecified", frequency: { count: 2, unit: "month" } },
    { id: "p2", name: "아빠", relation: "부모님", emoji: "🌳", ageYears: 64, ageAsOf: "2026-01-01", lifeExpectancy: 80, lifeExpectancyManual: false, countryCode: "KR", sex: "unspecified", frequency: { count: 2, unit: "month" } },
  ],
  moments: [],
  marriage: null,
  settings: { theme: "system" },
};

test("웹 체험판: 새로고침엔 남고, 새 창에서는 사라진다", async ({ page, context }) => {
  await page.goto("/setup");
  await page.getByLabel("내 나이").fill("35");
  await page.getByRole("button", { name: "저장하기" }).click();
  await page.waitForURL(/\/people\/new/);
  await page.getByLabel("이름").fill("엄마");
  await page.getByLabel("나이", { exact: true }).fill("60");
  await page.getByRole("button", { name: "추가하기" }).click();
  await page.waitForURL(/\/people/);

  // 기록은 이 창에만 있다. 브라우저에 오래 남는 자리(localStorage)에는 없다.
  expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBeNull();
  expect(await page.evaluate((k) => sessionStorage.getItem(k), STORAGE_KEY)).toContain("엄마");

  await page.reload();
  await expect(page.getByText("엄마").first()).toBeVisible();

  const fresh = await context.newPage();
  await fresh.goto("/");
  await fresh.waitForURL(/\/setup\/?$/);
});

test("웹 체험판: 인연 둘째부터는 앱 안내, 「앱으로 가져가기」는 백업 파일", async ({ page }) => {
  await page.goto("/setup");
  await page.getByLabel("내 나이").fill("35");
  await page.getByRole("button", { name: "저장하기" }).click();
  await page.waitForURL(/\/people\/new/);
  await page.getByLabel("이름").fill("엄마");
  await page.getByLabel("나이", { exact: true }).fill("60");
  await page.getByRole("button", { name: "추가하기" }).click();
  await page.waitForURL(/\/people/);

  await page.goto("/people/new");
  await expect(page.getByRole("heading", { name: "웹 체험판에서는 인연을 1명까지 적을 수 있어요." })).toBeVisible();
  await expect(page.getByLabel("이름")).toHaveCount(0);
  // 스토어 주소가 생기기 전에는 받기 단추가 없다.
  await expect(page.getByRole("link", { name: /Google Play|App Store/ })).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "앱으로 가져가기" }).click();
  const file = await download;
  const json = JSON.parse(readFileSync(await file.path(), "utf8"));
  expect(json.people.map((p: { name: string }) => p.name)).toEqual(["엄마"]);

  // 순간은 따로 1개까지 된다.
  await page.goto("/moments/new");
  await expect(page.getByRole("heading", { name: /웹 체험판/ })).toHaveCount(0);
});

test("체험판 전에 웹에 저장해 둔 기록: 이번 창으로 옮기고 한 번 알린 뒤, 옛 자리는 지운다", async ({ page, context }) => {
  await page.goto("/privacy");
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(OLD_RECORD)]);
  await page.goto("/people");
  await expect(page.getByText("아빠").first()).toBeVisible();
  await expect(page.getByText(/웹은 이제 체험판이라/)).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBeNull();

  // 닫기 전에 새로고침해도 안내는 남고, 닫으면 다시 뜨지 않는다.
  await page.reload();
  await expect(page.getByText(/웹은 이제 체험판이라/)).toBeVisible();
  await page.getByRole("button", { name: "알겠어요" }).click();
  await page.reload();
  await expect(page.getByText("아빠").first()).toBeVisible();
  await expect(page.getByText(/웹은 이제 체험판이라/)).toHaveCount(0);

  // 이미 넘게 적힌 기록은 그대로 두고, 더 추가하는 것만 막는다.
  await page.goto("/people/new");
  await expect(page.getByRole("heading", { name: /웹 체험판/ })).toBeVisible();

  const fresh = await context.newPage();
  await fresh.goto("/");
  await fresh.waitForURL(/\/setup\/?$/);
});
