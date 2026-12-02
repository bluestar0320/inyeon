"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { defineCopy, tr } from "@/lib/i18n";
import { isNativeApp } from "@/lib/nativeShare";
import WebPilot from "@/components/WebPilot";
import { isPilot } from "@/lib/storageKey";
import { FREE, LIMITS_ON, buy, isBlocked, limitOf, restore, storePrice, useUnlocked } from "@/lib/unlock";

const COPY = defineCopy({
  ko: {
    people: (n: number) => `인연은 ${n}명까지 무료로 적을 수 있어요.`,
    moments: (n: number) => `순간은 ${n}개까지 무료로 적을 수 있어요.`,
    body: "한 번만 결제하면 인연도 순간도 계속 추가할 수 있어요. 광고도 구독도 없어요.",
    buy: "한 번 결제하고 계속 추가하기",
    restore: "예전에 결제했어요",
    notFound: "이 계정으로 결제한 기록을 찾지 못했어요.",
    failed: "결제가 끝나지 않았어요. 인터넷이 꺼져 있다면 켠 뒤 다시 해 주세요.",
    offline: "스토어에 연결하지 못했어요. 인터넷을 켠 뒤 다시 눌러 주세요.",
    pending: "결제가 아직 처리 중이에요. 끝나면 이 화면을 다시 열어 주세요.",
    pilotPeople: (n: number) => `웹 체험판에서는 인연을 ${n}명까지 적을 수 있어요.`,
    pilotMoments: (n: number) => `웹 체험판에서는 순간을 ${n}개까지 적을 수 있어요.`,
    web: "앱을 받으면 계속 적을 수 있어요. 여기 적은 것도 앱으로 가져갈 수 있어요.",
    back: "돌아가기",
  },
  en: {
    people: (n: number) => `You can keep up to ${n} people for free.`,
    moments: (n: number) => `You can keep up to ${n} moments for free.`,
    body: "Pay once and keep adding people and moments. No ads, no subscription.",
    buy: "Pay once and keep adding",
    restore: "I already paid",
    notFound: "We couldn't find a purchase on this account.",
    failed: "The payment didn't go through. If you're offline, connect and try again.",
    offline: "Couldn't reach the store. Connect to the internet and tap again.",
    pending: "Your payment is still processing. Open this screen again once it's done.",
    pilotPeople: (n: number) => `The web trial keeps up to ${n} person.`,
    pilotMoments: (n: number) => `The web trial keeps up to ${n} moment.`,
    web: "Get the app to keep adding. You can take what you wrote here with you.",
    back: "Go back",
  },
  ja: {
    people: (n: number) => `大切な人は${n}人まで無料で記録できます。`,
    moments: (n: number) => `ひとときは${n}つまで無料で記録できます。`,
    body: "一度だけ支払えば、大切な人もひとときも続けて追加できます。広告も定期購入もありません。",
    buy: "一度支払って追加を続ける",
    restore: "以前に支払いました",
    notFound: "このアカウントでの購入が見つかりませんでした。",
    failed: "支払いが完了しませんでした。オフラインならネットにつないでもう一度お試しください。",
    offline: "ストアに接続できませんでした。インターネットにつないでもう一度押してください。",
    pending: "支払いはまだ処理中です。終わったらこの画面をもう一度開いてください。",
    pilotPeople: (n: number) => `ウェブのお試し版では、大切な人は${n}人まで記録できます。`,
    pilotMoments: (n: number) => `ウェブのお試し版では、ひとときは${n}つまで記録できます。`,
    web: "アプリを入れれば続けて追加できます。ここに書いたものもアプリに持っていけます。",
    back: "戻る",
  },
  es: {
    people: (n: number) => `Puedes guardar hasta ${n} personas gratis.`,
    moments: (n: number) => `Puedes guardar hasta ${n} momentos gratis.`,
    body: "Paga una sola vez y sigue añadiendo personas y momentos. Sin anuncios ni suscripción.",
    buy: "Pagar una vez y seguir añadiendo",
    restore: "Ya pagué",
    notFound: "No encontramos ninguna compra en esta cuenta.",
    failed: "El pago no se completó. Si no tienes conexión, conéctate e inténtalo de nuevo.",
    offline: "No pudimos conectar con la tienda. Conéctate a internet y vuelve a tocar.",
    pending: "El pago aún se está procesando. Vuelve a abrir esta pantalla cuando termine.",
    pilotPeople: (n: number) => `La prueba web guarda hasta ${n} persona.`,
    pilotMoments: (n: number) => `La prueba web guarda hasta ${n} momento.`,
    web: "Descarga la app para seguir añadiendo. Puedes llevarte lo que escribiste aquí.",
    back: "Volver",
  },
  zh: {
    people: (n: number) => `亲友最多可免费记录${n}位。`,
    moments: (n: number) => `时光最多可免费记录${n}个。`,
    body: "只需付款一次，就能继续添加亲友和时光。没有广告，也不是订阅。",
    buy: "付款一次，继续添加",
    restore: "我之前付过款",
    notFound: "没有找到此账号的购买记录。",
    failed: "付款未完成。如果没有联网，请连接后再试。",
    offline: "无法连接到商店。请连接网络后再点一次。",
    pending: "付款仍在处理中。完成后请重新打开此页面。",
    pilotPeople: (n: number) => `网页试用版最多可记录${n}位亲友。`,
    pilotMoments: (n: number) => `网页试用版最多可记录${n}个时光。`,
    web: "下载应用就能继续添加。在这里写下的内容也能带过去。",
    back: "返回",
  },
});

type Kind = keyof typeof FREE;

/**
 * 앱을 켤 때 한 번, 산 기록을 스토어와 맞춘다(환불·손으로 고친 값·다시 설치·늦게 끝난 결제).
 * 인터넷이 없으면 아무것도 바꾸지 않는다. 제한이 꺼져 있으면 묻지도 않는다.
 */
export function PurchaseCheck() {
  useEffect(() => {
    if (LIMITS_ON) restore();
  }, []);
  return null;
}

/** 무료 개수를 넘겨 추가하려 할 때만 편집 화면 대신 결제 화면을 보인다. */
export default function AddGate({ kind, count, children }: { kind: Kind; count: number; children: ReactNode }) {
  const unlocked = useUnlocked();
  if (!isBlocked(kind, count, unlocked)) return <>{children}</>;
  return <Paywall kind={kind} />;
}

function Paywall({ kind }: { kind: Kind }) {
  const t = tr(COPY);
  const native = isNativeApp();
  const pilot = isPilot();
  const [price, setPrice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!native) return;
    storePrice().then(setPrice);
    // 다시 깔았거나 기기를 바꾼 사람: 산 기록이 있으면 묻지 않고 풀어 준다.
    restore();
  }, [native]);

  const run = async (job: () => Promise<string | null>) => {
    setBusy(true);
    setNote(await job());
    setBusy(false);
  };

  return (
    <div className="space-y-5 pt-2">
      <h1 className="text-xl font-semibold tracking-tight text-ink-900">
        {pilot ? (kind === "people" ? t.pilotPeople : t.pilotMoments)(limitOf(kind)) : t[kind](FREE[kind])}
      </h1>
      <p className="text-sm leading-relaxed text-ink-600">{native ? t.body : t.web}</p>
      {pilot && <WebPilot note={false} />}
      {native && (
        <div className="space-y-3">
          <button
            type="button"
            className="btn-primary w-full"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const r = await buy();
                return r === "done" ? null : r === "pending" ? t.pending : t.failed;
              })
            }
          >
            {t.buy}
            {price && ` · ${price}`}
          </button>
          <button
            type="button"
            className="btn-secondary w-full"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const r = await restore();
                return r === "owned" ? null : r === "none" ? t.notFound : t.offline;
              })
            }
          >
            {t.restore}
          </button>
        </div>
      )}
      {note && (
        <p role="status" className="text-sm text-ink-600">
          {note}
        </p>
      )}
      <Link href={kind === "people" ? "/people" : "/moments"} className="btn-secondary w-full" prefetch={false}>
        {t.back}
      </Link>
    </div>
  );
}
