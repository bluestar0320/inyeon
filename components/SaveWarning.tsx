"use client";

import Link from "next/link";

import { defineCopy, tr } from "@/lib/i18n";
import { CARRIED, takeToApp } from "@/components/WebPilot";
import { dismissCarried, dismissChangedElsewhere, useCarried, useChangedElsewhere, useSaveFailed } from "@/lib/store";

const COPY = defineCopy({
  ko: {
    text: "저장하지 못했습니다. 저장 공간이 가득 찼거나 막혀 있어, 새로고침하면 방금 바꾼 내용이 사라집니다. 긴 메모를 줄이거나 내보내기로 백업해 두세요.",
    action: "내보내기",
  },
  en: {
    text: "Couldn't save. Storage is full or blocked, so your latest changes will be lost on reload. Shorten long notes or export a backup.",
    action: "Export",
  },
  ja: {
    text: "保存できませんでした。保存領域がいっぱいか制限されているため、再読み込みすると直前の変更が消えます。長いメモを短くするか、エクスポートでバックアップしてください。",
    action: "エクスポート",
  },
  es: {
    text: "No se pudo guardar. El almacenamiento está lleno o bloqueado, así que tus últimos cambios se perderán al recargar. Acorta las notas largas o exporta una copia.",
    action: "Exportar",
  },
  zh: {
    text: "未能保存。存储空间已满或被阻止，刷新后刚才的更改会丢失。请缩短较长的备注，或导出备份。",
    action: "导出",
  },
});

const ELSEWHERE = defineCopy({
  ko: { text: "다른 창에서 고친 내용이 있어서, 이 화면도 그대로 맞췄어요.", close: "알겠어요" },
  en: { text: "Something was changed in another window, so this screen now shows that version.", close: "Got it" },
  ja: { text: "別のウィンドウで変更があったので、この画面もそれに合わせました。", close: "わかりました" },
  es: { text: "Se hicieron cambios en otra ventana, así que esta pantalla ya muestra esa versión.", close: "Entendido" },
  zh: { text: "另一个窗口里有改动，这个页面也已跟着更新。", close: "知道了" },
});

/** 다른 창이 저장해서 화면이 바뀌었을 때. 닫을 때까지 남는다. */
function ChangedElsewhere() {
  const changed = useChangedElsewhere();
  if (!changed) return null;
  const t = tr(ELSEWHERE);
  return (
    <div role="status" className="mx-auto w-full max-w-3xl px-4 pt-3">
      <p className="flex items-start justify-between gap-3 rounded-xl border border-ink-200 bg-surface px-4 py-3 text-xs leading-relaxed text-ink-600">
        <span>{t.text}</span>
        <button type="button" className="shrink-0 font-semibold underline" onClick={dismissChangedElsewhere}>
          {t.close}
        </button>
      </p>
    </div>
  );
}

/** 체험판이 되기 전에 웹에 저장해 둔 기록을 옮겨 왔을 때 한 번. 닫거나 파일을 받으면 사라진다. */
function Carried() {
  const t = tr(CARRIED);
  return (
    <div role="status" className="mx-auto w-full max-w-3xl px-4 pt-3">
      <div className="space-y-2 rounded-xl border border-ink-200 bg-surface px-4 py-3 text-xs leading-relaxed text-ink-600">
        <p>{t.text}</p>
        <div className="flex gap-4">
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              takeToApp();
              dismissCarried();
            }}
          >
            {t.take}
          </button>
          <button type="button" className="underline" onClick={dismissCarried}>
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 저장이 실패하는 동안만 뜬다. 조용히 넘기면 사용자는 저장된 줄 안다(lib/store.ts). */
export default function SaveWarning() {
  const failed = useSaveFailed();
  const carried = useCarried();
  if (!failed) return carried ? <Carried /> : <ChangedElsewhere />;
  const t = tr(COPY);
  return (
    <div role="alert" className="mx-auto w-full max-w-3xl px-4 pt-3">
      <p className="rounded-xl bg-accent-50 px-4 py-3 text-xs leading-relaxed text-accent-600">
        {t.text}{" "}
        <Link href="/settings#backup" className="font-semibold underline">
          {t.action}
        </Link>
      </p>
    </div>
  );
}
