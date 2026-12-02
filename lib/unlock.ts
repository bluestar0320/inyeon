import { useSyncExternalStore } from "react";

import { isPilot } from "./storageKey.ts";

/*
 * 무료는 인연 3명·순간 3개. 한 번 결제하면 끝없이 추가한다(구독 아님).
 * 이미 넘게 적은 기록은 건드리지 않는다. 새로 추가할 때만 묻는다.
 *
 * 구매 여부는 기록(AppState)과 따로 이 기기에 둔다. 백업 파일에 실리면 남의 백업으로 풀 수 있고,
 * 「기록 모두 지우기」로 산 것까지 사라지면 안 된다. 기기를 바꾸면 결제 화면에서 스토어에 다시 묻는다.
 */

/** Play·App Store 상품이 생기기 전까지는 끈다. 결제가 안 되는데 막기만 하면 사람이 갇힌다. */
export const LIMITS_ON = false;
export const FREE = { people: 3, moments: 3 } as const;
/** 두 스토어 콘솔에 같은 이름으로 만드는 일회성 상품. */
export const PRODUCT_ID = "unlimited";

const KEY = "relationship-countdown.unlocked";

/** 웹 체험판은 결제와 상관없이 인연 1명·순간 1개까지. 더 적으려면 앱을 받는다. */
export const PILOT_FREE = 1;

export function limitOf(kind: keyof typeof FREE, pilot = isPilot()): number {
  return pilot ? PILOT_FREE : FREE[kind];
}

export function isBlocked(kind: keyof typeof FREE, count: number, unlocked: boolean, on = LIMITS_ON, pilot = isPilot()): boolean {
  if (pilot) return count >= PILOT_FREE;
  return on && !unlocked && count >= FREE[kind];
}

const listeners = new Set<() => void>();

function isNative(): boolean {
  return typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.() === true;
}

function read(): boolean {
  // 웹에서는 결제를 받지 않는다. 개발자 도구로 이 값을 써 넣어도 웹에서는 풀리지 않는다.
  if (!isNative()) return false;
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function mark(owned: boolean): void {
  try {
    if (owned) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // 저장이 막힌 기기: 이번 실행 동안만이라도 맞게 아래에서 알린다. 다음엔 다시 스토어에 묻는다.
  }
  memo = owned;
  listeners.forEach((l) => l());
}

/** 저장소(store.ts)가 새 항목을 받을지 정할 때 쓴다. 훅 밖에서 읽는 값. */
export function unlockedNow(): boolean {
  return (memo ??= read());
}

let memo: boolean | null = null;

export function useUnlocked(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    unlockedNow,
    () => false,
  );
}

async function plugin() {
  return import("@capgo/native-purchases");
}

/** 스토어에 적힌 가격(나라마다 다르다). 웹이거나 상품이 아직 없으면 null. */
export async function storePrice(): Promise<string | null> {
  try {
    const { NativePurchases, PURCHASE_TYPE } = await plugin();
    const { product } = await NativePurchases.getProduct({ productIdentifier: PRODUCT_ID, productType: PURCHASE_TYPE.INAPP });
    return product.priceString || null;
  } catch {
    return null;
  }
}

export type StoreAnswer = "owned" | "none" | "offline";

/**
 * 이 계정으로 산 적이 있는지 스토어에 묻고, 답에 맞춰 이 기기의 표시를 고친다.
 * - 있으면 푼다: 다시 깔았거나 폰을 바꿨거나, 기다리던 현금 결제가 끝난 사람.
 * - 스토어가 "없다"고 분명히 답하면 다시 잠근다: 환불받았거나, 폰 안의 값을 손으로 고친 경우.
 * - 연결이 안 되면(비행기 모드 등) 아무것도 바꾸지 않는다. 산 사람은 인터넷 없이도 계속 쓴다.
 * 잠가도 기록은 그대로고 새로 추가하는 것만 막힌다.
 */
export async function restore(): Promise<StoreAnswer> {
  if (!isNative()) return "offline";
  try {
    const { NativePurchases, PURCHASE_TYPE } = await plugin();
    await NativePurchases.restorePurchases().catch(() => {});
    const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP });
    // 안드로이드는 purchaseState "1"이 결제 완료다(대기 중인 현금 결제는 아직 아니다). iOS에는 이 값이 없다.
    const owned = purchases.some(
      (p) => p.productIdentifier === PRODUCT_ID && (p.purchaseState === undefined || p.purchaseState === "1"),
    );
    mark(owned);
    return owned ? "owned" : "none";
  } catch {
    return "offline";
  }
}

export type BuyResult = "done" | "pending" | "failed";

export async function buy(): Promise<BuyResult> {
  try {
    const { NativePurchases, PURCHASE_TYPE } = await plugin();
    const t = await NativePurchases.purchaseProduct({ productIdentifier: PRODUCT_ID, productType: PURCHASE_TYPE.INAPP });
    if (t.purchaseState !== undefined && t.purchaseState !== "1") return "pending";
    mark(true);
    return "done";
  } catch {
    // 사람이 결제 창을 닫은 것도 여기로 온다. 화면에서는 조용히 그대로 둔다.
    return "failed";
  }
}
