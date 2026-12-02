"use client";

import { todayISO } from "@/lib/format";
import { defineCopy, tr } from "@/lib/i18n";
import { exportState } from "@/lib/store";

/*
 * 웹은 체험판이다(lib/storageKey.ts isPilot). 적은 것은 창을 닫으면 사라지고, 계속 쓰려면 앱을 받아
 * 「앱으로 가져가기」로 받은 파일을 앱 설정의 「불러오기」로 넣는다(백업 파일과 같은 형식).
 */

/** 스토어에 올라가면 채운다. 비어 있으면 그 단추는 보이지 않는다(없는 주소로 보내지 않는다). */
export const PLAY_URL = "";
export const APP_STORE_URL = "";

const COPY = defineCopy({
  ko: {
    note: "웹은 체험판이에요. 여기 적은 내용은 이 창을 닫으면 사라져요.",
    take: "앱으로 가져가기",
    takeHint: "받은 파일을 앱의 「나」 → 「불러오기」로 넣으면 그대로 이어져요.",
    play: "Google Play에서 받기",
    appStore: "App Store에서 받기",
    filePrefix: "몇번더",
  },
  en: {
    note: "The web version is a trial. What you add here disappears when you close this window.",
    take: "Take it to the app",
    takeHint: "Open the file in the app under Me → Import and you'll pick up where you left off.",
    play: "Get it on Google Play",
    appStore: "Download on the App Store",
    filePrefix: "how-many-more",
  },
  ja: {
    note: "ウェブ版はお試しです。ここに書いた内容はこのウィンドウを閉じると消えます。",
    take: "アプリに持っていく",
    takeHint: "受け取ったファイルをアプリの「わたし」→「インポート」で入れると、そのまま続けられます。",
    play: "Google Play で入手",
    appStore: "App Store からダウンロード",
    filePrefix: "あと何回",
  },
  es: {
    note: "La versión web es de prueba. Lo que añadas aquí desaparece al cerrar esta ventana.",
    take: "Llevarlo a la app",
    takeHint: "Abre el archivo en la app desde Yo → Importar y seguirás donde lo dejaste.",
    play: "Disponible en Google Play",
    appStore: "Descárgalo en el App Store",
    filePrefix: "cuantas-veces-mas",
  },
  zh: {
    note: "网页版是试用版。在这里写下的内容，关闭此窗口后就会消失。",
    take: "带到应用里",
    takeHint: "在应用的「我」→「导入」中打开这个文件，就能接着用。",
    play: "在 Google Play 下载",
    appStore: "在 App Store 下载",
    filePrefix: "还有几次",
  },
});

/** 지금 기록을 백업 파일 형식 그대로 내려받는다. 웹 전용(앱 WebView는 <a download>를 듣지 않는다). */
export function takeToApp(): void {
  const prefix = tr(COPY).filePrefix;
  const url = URL.createObjectURL(new Blob([exportState()], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${prefix}-${todayISO()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

/** 「앱으로 가져가기」와 스토어 단추. note를 끄면 안내 문장 없이 단추만. */
export default function WebPilot({ note = true }: { note?: boolean }) {
  const t = tr(COPY);
  return (
    <div className="space-y-3">
      {note && <p className="text-xs leading-relaxed text-ink-600">{t.note}</p>}
      <div className="space-y-1.5">
        <button type="button" className="btn-secondary w-full" onClick={takeToApp}>
          {t.take}
        </button>
        <p className="text-xs leading-relaxed text-ink-400">{t.takeHint}</p>
      </div>
      {(PLAY_URL || APP_STORE_URL) && (
        <div className="grid grid-cols-2 gap-2">
          {PLAY_URL && (
            <a href={PLAY_URL} target="_blank" rel="noopener noreferrer" className="btn-secondary text-center">
              {t.play}
            </a>
          )}
          {APP_STORE_URL && (
            <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" className="btn-secondary text-center">
              {t.appStore}
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/** SaveWarning이 쓰는 문구: 체험판이 되기 전에 저장해 둔 기록을 이 창으로 옮겨 왔을 때. */
export const CARRIED = defineCopy({
  ko: { text: "웹은 이제 체험판이라, 전에 저장해 둔 기록도 이 창을 닫으면 사라져요. 계속 쓰려면 지금 파일로 받아 앱으로 옮겨 주세요.", take: "앱으로 가져가기", close: "알겠어요" },
  en: { text: "The web version is now a trial, so your saved records will disappear when you close this window. To keep them, download the file now and move it to the app.", take: "Take it to the app", close: "Got it" },
  ja: { text: "ウェブ版はお試しになったため、以前に保存した記録もこのウィンドウを閉じると消えます。続けて使うなら、今ファイルで受け取ってアプリに移してください。", take: "アプリに持っていく", close: "わかりました" },
  es: { text: "La versión web ahora es de prueba, así que tus registros guardados desaparecerán al cerrar esta ventana. Para conservarlos, descarga el archivo ahora y pásalo a la app.", take: "Llevarlo a la app", close: "Entendido" },
  zh: { text: "网页版现在是试用版，之前保存的记录在关闭此窗口后也会消失。想继续使用，请现在下载文件并导入应用。", take: "带到应用里", close: "知道了" },
});
