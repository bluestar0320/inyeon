/**
 * 저장소 키. 일부러 "use client" 없는 모듈에 둔다.
 *
 * store.ts는 클라이언트 모듈이라 서버 컴포넌트(layout.tsx)에서 값을 가져오면
 * undefined가 된다. 테마를 화면 그리기 전에 칠하는 인라인 스크립트가 이 키를 서버에서
 * 문자열로 박아야 해서, 양쪽이 같이 쓸 수 있는 자리가 필요하다.
 */
export const STORAGE_KEY = "relationship-countdown.v1";

/*
 * 웹은 체험판이다. 기록을 이 창(sessionStorage)에만 둬서 새로고침에는 남고, 창을 닫거나 새로 접속하면 사라진다.
 * 설치한 앱만 localStorage에 계속 둔다. 개수 제한(lib/unlock.ts)도 이 값을 따른다.
 * e2e 빌드(NEXT_PUBLIC_E2E)에서만 「inyeon.e2eFull」 표시로 앱처럼 돌린다. 배포 빌드에서는 이 갈래가 빠진다.
 */
export function isPilot(): boolean {
  if (typeof window === "undefined") return false;
  if (window.Capacitor?.isNativePlatform?.() === true) return false;
  try {
    if (process.env.NEXT_PUBLIC_E2E === "1" && window.localStorage.getItem("inyeon.e2eFull") === "1") return false;
  } catch {
    // 저장소를 못 읽으면 체험판으로 본다.
  }
  return true;
}

/** 기록을 두는 곳. 웹 체험판은 창이 닫히면 사라지는 sessionStorage, 앱은 localStorage. */
export function recordStorage(): Storage {
  return isPilot() ? window.sessionStorage : window.localStorage;
}
