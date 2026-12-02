"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { todayISO } from "./format";
import { DEFAULT_COUNTRY_CODE, lookupLifeExpectancy, refreshLifeSpan } from "./lifeExpectancy";
import { cleanBondDetail, cleanBonds } from "./bonds";
import { cleanAhead } from "./future";
import { cleanMeetings, cleanMemories, cleanSaying } from "./meetings";
import { mirrorRead, mirrorWrite } from "./nativeMirror";
import { loadPhotos, writePhotos } from "./photoStore";
import { newId } from "./presets";
import { STORAGE_KEY, isPilot, recordStorage } from "./storageKey";
import { isBlocked, unlockedNow } from "./unlock";
import { LANGS } from "./i18n";
import type {
  AppState,
  CalcFilter,
  Frequency,
  MarriagePlan,
  Moment,
  Person,
  Profile,
  Scenario,
  Settings,
} from "./types";

export const DEFAULT_SETTINGS: Settings = {
  // 처음 보는 사람에게는 「찡하게」로 말한다. 다시 온 사람은 결과 아래에서 바꿀 수 있다.
  tone: "aware",
  theme: "system",
  showPast: true,
};

/**
 * 서버 렌더와 하이드레이션 직후에 쓰이는 스냅샷. 같은 객체를 계속 돌려줘야
 * useSyncExternalStore가 무한 루프에 빠지지 않는다.
 */
const EMPTY_STATE: AppState = {
  version: 1,
  profile: null,
  people: [],
  moments: [],
  marriage: null,
  settings: DEFAULT_SETTINGS,
};

let state: AppState = EMPTY_STATE;
let booting = false;
let booted = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/*
 * 저장된 기록을 지금 시점에 맞춘다. 두 가지를 손본다.
 *
 * 1) ageAsOf가 없는 옛 기록은 오늘로 채운다. 언제 적어 넣었는지 알 길이 없으니
 *    지금부터 세기 시작한다 — 과거를 지어내는 것보다 낫다. 이 값은 불러온 직후
 *    한 번 저장돼서, 다음부터는 제대로 굴러간다.
 * 2) 직접 고치지 않은 예상 수명은 지금 나이로 다시 구한다.
 */
function refresh<T extends { ageYears?: number; ageAsOf?: string }>(span: T): T {
  const withDate =
    span.ageYears !== undefined && !span.ageAsOf ? { ...span, ageAsOf: todayISO() } : span;
  return refreshLifeSpan(withDate as T & Parameters<typeof refreshLifeSpan>[0]) as T;
}

const UNITS = ["day", "week", "month", "quarter", "year", "year2", "year3", "year5", "year10"];
const FILTER_KINDS = ["multiplier", "decay", "window", "cap"];
const TONES = ["calm", "warm", "aware"];
const THEMES = ["system", "light", "dark"];
const TEXT_SIZES = ["large", "xlarge"];

/*
 * 저장소와 불러온 파일에서 온 기록을 믿지 않는다.
 *
 * 앱이 쓴 기록이라도 옛 버전이 쓴 것일 수 있고, 불러오기는 사람이 고친 파일일 수 있다.
 * 모양이 어긋난 값 하나가 화면을 그리다 터지면(빈도가 없으면 toPerYear에서, 제목이
 * 글자가 아니면 trim에서, 모르는 언어면 문구를 못 찾아서) 그 상태가 저장된 채 열 때마다
 * 오류 화면이 뜬다. 무작위 점검(e2e/fuzz.spec.ts)으로 실제로 찾은 것들이다.
 * 그래서 여기 한 곳에서 걸러 낸다. 고칠 수 있는 건 고치고, 없으면 빼거나 기본값을 쓴다.
 */
type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  !!value && typeof value === "object" && !Array.isArray(value);
// 불러온 파일의 글은 길이를 묶는다. 수백 KB짜리 이름이면 공유 카드가 글자를 재다가 멈춘다.
const text = (value: unknown): string | undefined => (typeof value === "string" ? value.slice(0, 2000) : undefined);
const oneOf = <T,>(value: unknown, allowed: readonly string[], fallback: T): T =>
  allowed.includes(value as string) ? (value as T) : fallback;

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const SEXES = ["male", "female", "all"];
const LEVELS = ["good", "mid", "bad"];
const FILTER_NUMBERS = ["factor", "ratePerYear", "anchorYears", "fromYear", "toYear", "maxTotal"] as const;

function frequencyOk(value: unknown): boolean {
  return isObject(value) && finite(value.count) && UNITS.includes(value.unit as string);
}

/** 빈도는 0~1000(입력 칸과 같은 범위). 음수면 "주에 -5번"이 찍히고, 너무 크면 합이 Infinity가 되어 상세가 터진다. */
function fixFrequency(value: unknown): Frequency {
  const f = value as Frequency;
  return { unit: f.unit, count: Math.min(1000, Math.max(0, f.count)) };
}

/** 나이·수명처럼 사람마다 있는 칸. 숫자가 아니면 비우고, 수명은 표에서 다시 채운다. */
function repairSpan<T extends Loose>(item: T): T {
  const health = isObject(item.health)
    ? Object.fromEntries(
        Object.entries(item.health).filter(
          ([key, level]) => ["smoking", "drinking", "exercise"].includes(key) && LEVELS.includes(level as string),
        ),
      )
    : undefined;
  const countryCode = text(item.countryCode);
  const sex = oneOf(item.sex, SEXES, "all" as const);
  const expectancyOk = finite(item.lifeExpectancy) && item.lifeExpectancy > 0 && item.lifeExpectancy <= 150;
  return {
    ...item,
    ageYears: finite(item.ageYears) ? Math.max(0, item.ageYears) : undefined,
    ageAsOf: text(item.ageAsOf),
    birthDate: text(item.birthDate),
    countryCode,
    sex,
    health,
    lifeExpectancy: expectancyOk ? item.lifeExpectancy : lookupLifeExpectancy(countryCode, sex),
    lifeExpectancyManual: expectancyOk && item.lifeExpectancyManual === true,
  };
}

function repairFilters(value: unknown): CalcFilter[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((f): f is Loose => isObject(f) && FILTER_KINDS.includes(f.kind as string))
    .map((f) => ({
      ...(f as unknown as CalcFilter),
      ...Object.fromEntries(FILTER_NUMBERS.map((key) => [key, finite(f[key]) ? f[key] : undefined])),
      mode: oneOf(f.mode, ["only", "except"], undefined),
      id: text(f.id) ?? newId(),
      label: text(f.label) ?? "",
      enabled: f.enabled !== false,
    }));
}

function repairScenarios(value: unknown): Scenario[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter((s): s is Loose => isObject(s) && frequencyOk(s.frequency))
    .map((s) => ({
      id: text(s.id) ?? newId(),
      label: text(s.label) ?? "",
      frequency: fixFrequency(s.frequency),
      filters: repairFilters(s.filters),
    }));
}

export const OWN_PHOTO_MAX = 400_000;

function ownPhotoOk(value: unknown): value is string {
  return typeof value === "string" && value.length <= OWN_PHOTO_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value);
}

/** 우리가 만드는 id(UUID나 시각-난수) 모양. 주소(?id=)에 그대로 들어가므로 이 밖의 글자는 받지 않는다. */
const ID_OK = /^[A-Za-z0-9_-]{1,64}$/;

/** 인연과 순간이 함께 가진 부분을 고친다. 빈도가 없으면 셀 수가 없으니 뺀다. */
function repairCommon(item: unknown): Loose | null {
  if (!isObject(item) || typeof item.id !== "string" || !frequencyOk(item.frequency)) return null;
  return {
    ...item,
    // 손으로 고친 백업 등에서 이상한 id가 오면 새로 준다. 불러오기 직후 저장되니 한 번만 바뀐다.
    id: ID_OK.test(item.id) ? item.id : newId(),
    frequency: fixFrequency(item.frequency),
    filters: repairFilters(item.filters),
    scenarios: repairScenarios(item.scenarios),
    emoji: text(item.emoji),
    // 모르는 키는 photoFor가 공용 사진으로 떨어뜨린다. 여기서 걸러 내지 않는다.
    photo: text(item.photo),
    // 불러오기로 들어온 값이 <img src>에 그대로 들어가므로 우리가 만든 모양(JPEG data URL)만 받는다.
    ownPhoto: ownPhotoOk(item.ownPhoto) ? item.ownPhoto : undefined,
    note: text(item.note),
    since: text(item.since),
    createdAt: text(item.createdAt) ?? "",
    updatedAt: text(item.updatedAt) ?? "",
  };
}

function repairPerson(raw: unknown): Person | null {
  const item = repairCommon(raw);
  if (!item) return null;
  const h = item.horizon;
  const horizon =
    isObject(h) &&
    (h.kind === "life" || (h.kind === "untilMyAge" && finite(h.age)) || (h.kind === "years" && finite(h.years)))
      ? h
      : undefined;
  const g = item.growth;
  const growth =
    isObject(g) && finite(g.adultAge) && frequencyOk(g.dinners)
      ? { adultAge: g.adultAge, dinners: fixFrequency(g.dinners) }
      : undefined;
  return {
    ...repairSpan(item),
    name: text(item.name) ?? "",
    relation: text(item.relation),
    meetings: cleanMeetings(item.meetings),
    memories: cleanMemories(item.memories),
    saying: cleanSaying(item.saying),
    bonds: cleanBonds(item.bonds),
    bondDetail: cleanBondDetail(item.bondDetail),
    togetherScope: item.togetherScope === "year" ? "year" : undefined,
    // 한 번에 보내는 시간은 0~24시간. 음수가 들어오면 상세에 "한 번에 -3시간"이 찍혔다.
    hoursPerMeeting: finite(item.hoursPerMeeting) && item.hoursPerMeeting > 0
      ? Math.min(24, item.hoursPerMeeting)
      : undefined,
    horizon,
    growth,
    ahead: cleanAhead(item.ahead),
  } as unknown as Person;
}

function repairMoment(raw: unknown): Moment | null {
  const item = repairCommon(raw);
  if (!item) return null;
  const h = item.horizon;
  const horizon =
    isObject(h) &&
    (h.kind === "life" || (h.kind === "untilAge" && finite(h.age)) || (h.kind === "years" && finite(h.years)))
      ? h
      : { kind: "life" };
  return { ...item, title: text(item.title) ?? "", horizon } as unknown as Moment;
}

function repairMarriage(raw: unknown): MarriagePlan | null {
  if (!isObject(raw) || !finite(raw.targetAge) || !frequencyOk(raw.frequency)) return null;
  return {
    ...(raw as unknown as MarriagePlan),
    frequency: fixFrequency(raw.frequency),
    filters: repairFilters(raw.filters),
    note: text(raw.note),
    updatedAt: text(raw.updatedAt) ?? "",
  };
}

function repairSettings(raw: unknown): Settings {
  const value = isObject(raw) ? raw : {};
  return {
    tone: oneOf(value.tone, TONES, DEFAULT_SETTINGS.tone),
    theme: oneOf(value.theme, THEMES, DEFAULT_SETTINGS.theme),
    textSize: oneOf(value.textSize, TEXT_SIZES, undefined),
    showPast: typeof value.showPast === "boolean" ? value.showPast : DEFAULT_SETTINGS.showPast,
    language: oneOf(value.language, LANGS.map((lang) => lang.value), undefined),
    lastBackupAt: text(value.lastBackupAt),
    birthdayNotify: value.birthdayNotify === false ? false : undefined,
    // 불러온 파일의 값이다. id 꼴의 글자만, 개수도 묶어 둔다.
    peopleOrder: Array.isArray(value.peopleOrder)
      ? value.peopleOrder.filter((v): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v)).slice(0, 1000)
      : undefined,
  };
}

function keep<T>(items: unknown, repair: (raw: unknown) => T | null): T[] {
  if (!Array.isArray(items)) return [];
  return items.map(repair).filter((item): item is T => item !== null);
}

/** 불러오기 파일이 이 앱의 내보내기처럼 생겼는지. 아무 JSON이나 받아 기록을 비우지 않도록. */
export function looksLikeBackup(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const value = raw as Record<string, unknown>;
  return Array.isArray(value.people) && Array.isArray(value.moments) && "settings" in value;
}

/** 손으로 고친 백업에 같은 id가 둘이면 사진·순서·지우기가 엉킨다. 뒤에 나온 쪽에 새 id를 준다. */
function uniqueIds<T extends { id: string }>(items: T[], seen: Set<string>): T[] {
  return items.map((item) => {
    const id = seen.has(item.id) ? newId() : item.id;
    seen.add(id);
    return id === item.id ? item : { ...item, id };
  });
}

function normalise(raw: unknown): AppState {
  if (!isObject(raw)) return EMPTY_STATE;
  const seen = new Set<string>();
  return {
    version: 1,
    profile: isObject(raw.profile)
      ? { ...refresh(repairSpan(raw.profile) as unknown as Profile), nickname: text(raw.profile.nickname)?.trim().slice(0, 20) || undefined }
      : null,
    people: uniqueIds(keep(raw.people, repairPerson).map(refresh), seen),
    moments: uniqueIds(keep(raw.moments, repairMoment), seen),
    // 결혼 계획이 생기기 전에 저장된 데이터에는 이 키가 없다. null로 떨어뜨린다.
    marriage: repairMarriage(raw.marriage),
    settings: repairSettings(raw.settings),
  };
}

/**
 * 첫 렌더에서는 빈 상태를 쓰고, 마운트된 뒤에야 localStorage를 읽는다.
 * 서버 HTML과 클라이언트 첫 렌더를 일치시키기 위한 것이다.
 */
function boot(): void {
  if (booting) return;
  booting = true;
  let found = false;
  let raw: string | null = null;
  const pilot = isPilot();
  try {
    raw = recordStorage().getItem(STORAGE_KEY);
    // 웹이 체험판이 되기 전에 브라우저에 저장해 둔 기록: 이번 창으로 옮기고, 옛 자리는 아래에서 지운다.
    if (!raw && pilot) {
      raw = window.localStorage.getItem(STORAGE_KEY);
      carried = raw !== null;
    }
    if (raw) {
      state = normalise(JSON.parse(raw));
      found = true;
    }
  } catch {
    // 저장된 값이 깨졌거나 저장소를 못 쓰는 환경이면 빈 상태로 시작한다.
    state = EMPTY_STATE;
  }
  // 설치한 앱에서 localStorage가 비어 있으면(iOS가 저장 공간 때문에 지웠을 수 있다) 앱 파일의 사본에서 되살린다.
  const restore = found
    ? Promise.resolve()
    : mirrorRead().then((copy) => {
        if (!copy) return;
        try {
          state = normalise(JSON.parse(copy));
          found = true;
        } catch {
          // 사본도 깨졌으면 빈 상태 그대로.
        }
      });
  // 사진까지 붙인 뒤에 화면을 연다. 먼저 열면 기본 사진이 한 번 보였다가 바뀐다.
  // 웹 체험판은 사진도 기록 안에 넣어 이 창에만 둔다(stored는 null). 옛 기록을 옮길 때만 IndexedDB를 한 번 읽는다.
  let oldPhotos: string[] = [];
  void restore
    .then(() => (pilot && !carried ? new Map<string, string>() : loadPhotos()))
    .then(
      (photos) => {
        state = withPhotos(state, photos);
        if (pilot) oldPhotos = [...photos.keys()];
        else stored = new Map(photos);
      },
      () => undefined,
    )
    .finally(() => {
      booted = true;
      // 사진을 읽는 동안 다른 탭이 저장했으면 그쪽을 따른다. 안 그러면 아래 persist가 처음 읽은 옛 기록으로 덮어쓴다
      // (이 동안 들어온 storage 이벤트는 booted 전이라 버려진다).
      try {
        const latest = recordStorage().getItem(STORAGE_KEY);
        if (latest && latest !== raw) {
          state = withPhotos(normalise(JSON.parse(latest)), stored ?? new Map());
          found = true;
        }
      } catch {
        // 깨진 값이면 처음 읽은 것 그대로.
      }
      // 채워 넣은 ageAsOf를 바로 저장해 둔다. 안 그러면 다음에 열 때 또 오늘로
      // 채워져서 나이가 영영 제자리를 맴돈다. 기록 안에 있던 옛 사진도 이때 IndexedDB로 옮겨진다.
      if (found) persist();
      // 이 창에 다 옮겨 적은 뒤에만 옛 자리를 지운다. 못 옮겼으면 다음 접속에 다시 옮긴다.
      if (carried && !saveFailed) {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch {
          // 못 지우면 다음 접속에 또 옮겨 온다.
        }
        void writePhotos(new Map(), oldPhotos).catch(() => undefined);
      }
      // 안내는 닫을 때까지 이 창에 남긴다. 닫기 전에 새로고침하면 옛 자리는 이미 비어 있어 다시 알 길이 없다.
      try {
        if (carried) window.sessionStorage.setItem(CARRIED_KEY, "1");
        else if (pilot) carried = window.sessionStorage.getItem(CARRIED_KEY) === "1";
      } catch {
        // 못 남기면 이번 화면에서만 알린다.
      }
      emit();
    });
}

/** 체험판이 되기 전에 웹에 저장해 둔 기록을 이번 창으로 옮겨 왔는지. 한 번 알리고 닫는다(SaveWarning). */
let carried = false;
const CARRIED_KEY = "inyeon.carried";

export function useCarried(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => carried && booted,
    () => false,
  );
}

export function dismissCarried(): void {
  carried = false;
  try {
    window.sessionStorage.removeItem(CARRIED_KEY);
  } catch {
    // 지우지 못해도 이번 화면에서는 닫힌다.
  }
  emit();
}

/*
 * 사진은 IndexedDB에 따로 둔다(lib/photoStore.ts). stored는 IndexedDB에 들어 있는 사진(id → data URL)이고,
 * null이면 아직 못 읽었거나 IndexedDB를 못 쓰는 환경이다 — 그동안은 예전처럼 기록 안에 넣어 저장한다.
 */
let stored: Map<string, string> | null = null;
let syncing: Promise<void> = Promise.resolve();

type WithPhoto = { id: string; ownPhoto?: string };

function photosOf(current: AppState): Map<string, string> {
  const photos = new Map<string, string>();
  for (const item of [...current.people, ...current.moments] as WithPhoto[]) {
    if (item.ownPhoto) photos.set(item.id, item.ownPhoto);
  }
  return photos;
}

/** 기록 안에 사진이 없는 항목에만 붙인다(기록 안의 사진은 IndexedDB가 실패했을 때 남긴 더 새 것이다). */
function withPhotos(current: AppState, photos: Map<string, string>): AppState {
  const fill = <T extends WithPhoto>(item: T): T => {
    const photo = photos.get(item.id);
    return item.ownPhoto || !ownPhotoOk(photo) ? item : { ...item, ownPhoto: photo };
  };
  return { ...current, people: current.people.map(fill), moments: current.moments.map(fill) };
}

function withoutPhotos(current: AppState): AppState {
  const strip = <T extends WithPhoto>(item: T): T => (item.ownPhoto ? { ...item, ownPhoto: undefined } : item);
  return { ...current, people: current.people.map(strip), moments: current.moments.map(strip) };
}

/*
 * 바뀐 사진만 쓰고 없어진 사진은 지운다. 실패하면 IndexedDB를 포기하고 사진을 기록 안에 다시 넣는다.
 * 지우는 건 이 탭이 알고 있던(stored) 사진뿐이라, 다른 탭이 막 넣은 사진을 지우지 않는다.
 * ponytail: 두 탭에서 같은 사진을 거의 동시에 바꾸면 늦게 쓴 쪽이 이긴다. 기록(localStorage)도 마찬가지다.
 */
function syncPhotos(): void {
  syncing = syncing.then(async () => {
    const known = stored;
    if (!known) return;
    const photos = photosOf(state);
    const put = new Map([...photos].filter(([id, photo]) => known.get(id) !== photo));
    const remove = [...known.keys()].filter((id) => !photos.has(id));
    try {
      await writePhotos(put, remove);
      for (const [id, photo] of put) known.set(id, photo);
      for (const id of remove) known.delete(id);
    } catch {
      stored = null;
      persist();
      emit();
    }
  });
}

/*
 * 마지막 저장이 실패했는지. 화면은 계속 동작해야 하지만(시크릿 모드, 저장 공간 가득 참),
 * 조용히 넘기면 새로고침 때 기록이 사라진다 — 사용자는 저장된 줄 안다. 그래서 실패를
 * 들고 있다가 화면 위에 알린다(SaveWarning).
 */
let saveFailed = false;

function persist(): boolean {
  try {
    recordStorage().setItem(STORAGE_KEY, JSON.stringify(stored ? withoutPhotos(state) : state));
    saveFailed = false;
  } catch {
    saveFailed = true;
  }
  if (stored) syncPhotos();
  // 다 읽기 전에 쓰면 빈 상태가 좋은 사본을 덮는다.
  if (booted) mirrorWrite(() => JSON.stringify(state));
  return !saveFailed;
}

export function useSaveFailed(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => saveFailed,
    () => false,
  );
}

/*
 * 다른 탭(또는 설치한 앱과 브라우저)에서 저장하면 여기도 따라 읽는다. 안 그러면 늦게
 * 저장하는 쪽이 자기가 들고 있던 옛 상태로 상대가 추가한 것을 지운다.
 */
function onStorage(event: StorageEvent): void {
  // 체험판의 sessionStorage는 창마다 따로라 다른 창 소식이 없다. 옛 localStorage 소식은 무시한다.
  if (event.key !== STORAGE_KEY || !booted || event.storageArea !== recordStorage()) return;
  let next: AppState;
  try {
    next = event.newValue ? normalise(JSON.parse(event.newValue)) : EMPTY_STATE;
  } catch {
    return;
  }
  // 저쪽이 저장한 기록에는 사진이 빠져 있다. IndexedDB에서 다시 붙인다.
  void loadPhotos().then(
    (photos) => {
      state = withPhotos(next, photos);
      if (stored) stored = new Map(photos);
    },
    () => {
      state = next;
    },
  ).finally(() => {
    changedElsewhere = true;
    emit();
  });
}

/*
 * 다른 창(탭·설치한 앱)이 저장해서 이 화면이 바뀌었는지. 두 창에서 거의 동시에 고치면 늦게 저장한
 * 쪽이 남으므로, 화면이 말없이 바뀌지 않게 알린다(SaveWarning). 닫으면 다음 변경까지 숨는다.
 */
let changedElsewhere = false;

export function useChangedElsewhere(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => changedElsewhere,
    () => false,
  );
}

export function dismissChangedElsewhere(): void {
  changedElsewhere = false;
  emit();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AppState {
  return state;
}

function getServerSnapshot(): AppState {
  return EMPTY_STATE;
}

/** 저장까지 됐으면 true. */
export function update(mutate: (current: AppState) => AppState): boolean {
  state = mutate(state);
  const saved = persist();
  emit();
  return saved;
}

export function useAppState(): { state: AppState; hydrated: boolean } {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const hydrated = useSyncExternalStore(
    subscribe,
    () => booted,
    () => false,
  );
  useEffect(() => {
    boot();
  }, []);
  return { state: snapshot, hydrated };
}

export function useActions() {
  const saveProfile = useCallback((profile: Profile) => {
    update((current) => ({ ...current, profile }));
  }, []);

  const savePerson = useCallback((person: Person) => {
    update((current) => {
      const exists = current.people.some((p) => p.id === person.id);
      // 결제 화면을 지나지 않은 추가(창 두 개, 뒤로 가기, 지우고 새로 넣은 뒤 되돌리기)도 여기서 막는다.
      if (!exists && isBlocked("people", current.people.length, unlockedNow())) return current;
      const people = exists
        ? current.people.map((p) => (p.id === person.id ? person : p))
        : [...current.people, person];
      return { ...current, people };
    });
  }, []);

  const removePerson = useCallback((id: string) => {
    update((current) => ({ ...current, people: current.people.filter((p) => p.id !== id) }));
  }, []);

  const saveMoment = useCallback((moment: Moment) => {
    update((current) => {
      const exists = current.moments.some((m) => m.id === moment.id);
      if (!exists && isBlocked("moments", current.moments.length, unlockedNow())) return current;
      const moments = exists
        ? current.moments.map((m) => (m.id === moment.id ? moment : m))
        : [...current.moments, moment];
      return { ...current, moments };
    });
  }, []);

  const removeMoment = useCallback((id: string) => {
    update((current) => ({ ...current, moments: current.moments.filter((m) => m.id !== id) }));
  }, []);

  const saveMarriage = useCallback((marriage: MarriagePlan) => {
    update((current) => ({ ...current, marriage }));
  }, []);

  const removeMarriage = useCallback(() => {
    update((current) => ({ ...current, marriage: null }));
  }, []);

  const saveSettings = useCallback((settings: Partial<Settings>) => {
    update((current) => ({ ...current, settings: { ...current.settings, ...settings } }));
  }, []);

  /** 저장까지 됐으면 true. 불러오기는 실패하면 되돌려야 하므로 결과를 돌려준다. */
  const replaceAll = useCallback((next: unknown): boolean => update(() => normalise(next)), []);

  // 기록만 지운다. 언어·테마·톤은 기록이 아니라 이 기기의 취향이다.
  const clearAll = useCallback(() => {
    update((current) => ({ ...EMPTY_STATE, settings: current.settings }));
  }, []);

  return {
    saveProfile,
    savePerson,
    removePerson,
    saveMoment,
    removeMoment,
    saveMarriage,
    removeMarriage,
    saveSettings,
    replaceAll,
    clearAll,
  };
}

export function emptyProfile(): Profile {
  return {
    lifeExpectancy: lookupLifeExpectancy(DEFAULT_COUNTRY_CODE, "all"),
    lifeExpectancyManual: false,
    countryCode: DEFAULT_COUNTRY_CODE,
    sex: "all",
  };
}

export function emptyPerson(): Person {
  const now = new Date().toISOString();
  return {
    id: newId(),
    name: "",
    lifeExpectancy: lookupLifeExpectancy(DEFAULT_COUNTRY_CODE, "all"),
    lifeExpectancyManual: false,
    countryCode: DEFAULT_COUNTRY_CODE,
    sex: "all",
    frequency: { count: 1, unit: "month" },
    filters: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** 목표 나이는 현재 나이보다 뒤여야 의미가 있으므로, 나이를 알면 그 위에서 잡는다. */
export function emptyMarriage(currentAge: number | null): MarriagePlan {
  const base = currentAge === null ? 35 : Math.ceil((currentAge + 5) / 5) * 5;
  return {
    targetAge: Math.min(70, Math.max(20, base)),
    frequency: { count: 1, unit: "month" },
    filters: [],
    updatedAt: new Date().toISOString(),
  };
}

/*
 * 있는 순간을 본떠 새 순간을 만든다.
 *
 * "강아지 산책"을 강아지별로, "수영"을 장소별로, "만들기"를 공방별로 — 같은 것의
 * 변주를 반복해서 넣게 된다. 매번 빈도와 기간을 다시 고르는 건 같은 일을 두 번 하는
 * 것이다. 조건 필터까지 가져오되, 필터 id는 새로 뽑는다(배열 안에서만 유일하면
 * 되지만, 같은 id가 여기저기 흩어져 있으면 나중에 헷갈린다).
 */
export function momentFrom(source: Moment): Moment {
  const now = new Date().toISOString();
  return {
    ...source,
    id: newId(),
    filters: source.filters.map((filter) => ({ ...filter, id: newId() })),
    createdAt: now,
    updatedAt: now,
  };
}

export function emptyMoment(): Moment {
  const now = new Date().toISOString();
  return {
    id: newId(),
    title: "",
    frequency: { count: 1, unit: "year" },
    horizon: { kind: "life" },
    filters: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 목록 검색. 공백으로 나눈 모든 조각이 어느 필드엔가 들어 있으면 통과시킨다
 * ("어머 메모"처럼 두 단어로 좁히는 검색을 위해).
 */
export function matches(query: string, fields: (string | undefined)[]): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = fields.filter(Boolean).join(" ").toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function exportState(): string {
  return JSON.stringify(state, null, 2);
}
