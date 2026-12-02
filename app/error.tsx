"use client";

import { defineCopy, tr } from "@/lib/i18n";
import { loadPhotos } from "@/lib/photoStore";
import { STORAGE_KEY, recordStorage } from "@/lib/storageKey";
import { CONTACT_EMAIL } from "@/lib/contact";
import { mirrorClear } from "@/lib/nativeMirror";
import { isNativeApp, saveFileNatively } from "@/lib/nativeShare";
import { useState } from "react";

const COPY = defineCopy({
  ko: {
    fileName: "몇번더-기록.json",
    title: "화면을 그리지 못했습니다",
    body: "저장된 기록에 문제가 있을 수 있습니다. 다시 시도해 보고, 그래도 안 되면 기록을 파일로 받아 둔 뒤 지우고 새로 시작하세요. 기록은 이 기기 안에만 있으므로 지우면 되돌릴 수 없습니다.",
    retry: "다시 시도",
    download: "기록 내려받기",
    saved: "휴대폰의 문서/몇번더 폴더에 저장했어요.",
    reset: "기록 지우고 시작",
    report: "그래도 안 되면 메일로 알려 주세요.",
    reportLink: "문의 메일 보내기",
    reportSubject: "[몇번더] 화면 오류",
    reportBody: "어떤 화면에서 무엇을 하다가 생겼는지 적어 주시면 고치는 데 큰 도움이 됩니다.",
  },
  en: {
    fileName: "how-many-more-records.json",
    title: "Something went wrong showing this page",
    body: "Your saved records may have a problem. Try again, and if that doesn't help, download your records as a file, then clear them and start fresh. Records live only on this device, so clearing them can't be undone.",
    retry: "Try again",
    download: "Download records",
    saved: "Saved to Documents/몇번더 on your phone.",
    reset: "Clear records and start over",
    report: "If it keeps happening, please let us know.",
    reportLink: "Send an email",
    reportSubject: "[How Many More] Screen error",
    reportBody: "It helps a lot if you tell us which screen you were on and what you were doing.",
  },
  ja: {
    fileName: "あと何回-記録.json",
    title: "画面を表示できませんでした",
    body: "保存された記録に問題があるかもしれません。もう一度試して、それでもだめなら記録をファイルに保存してから消して、最初からはじめてください。記録はこの端末の中にだけあるので、消すと元に戻せません。",
    retry: "もう一度試す",
    download: "記録をダウンロード",
    saved: "端末の「ドキュメント/몇번더」フォルダに保存しました。",
    reset: "記録を消してはじめる",
    report: "それでも直らないときは、メールで教えてください。",
    reportLink: "問い合わせメールを送る",
    reportSubject: "[あと何回] 画面のエラー",
    reportBody: "どの画面で何をしていたときに起きたか書いていただけると、直すときにとても助かります。",
  },
  es: {
    fileName: "cuantas-veces-mas-registros.json",
    title: "No se pudo mostrar esta pantalla",
    body: "Puede que haya un problema con tus registros guardados. Vuelve a intentarlo y, si no funciona, descarga tus registros en un archivo, bórralos y empieza de nuevo. Los registros solo están en este dispositivo, así que borrarlos no se puede deshacer.",
    retry: "Reintentar",
    download: "Descargar registros",
    saved: "Guardado en Documentos/몇번더 de tu teléfono.",
    reset: "Borrar registros y empezar de nuevo",
    report: "Si sigue pasando, avísanos por correo.",
    reportLink: "Enviar un correo",
    reportSubject: "[Cuántas veces más] Error de pantalla",
    reportBody: "Nos ayuda mucho saber en qué pantalla estabas y qué estabas haciendo.",
  },
  zh: {
    fileName: "还有几次-记录.json",
    title: "页面无法显示",
    body: "保存的记录可能出了问题。请再试一次；如果还是不行，先把记录下载成文件，再清除并重新开始。记录只保存在这台设备上，清除后无法恢复。",
    retry: "重试",
    download: "下载记录",
    saved: "已保存到手机的“文档/몇번더”文件夹。",
    reset: "清除记录并重新开始",
    report: "如果还是不行，请发邮件告诉我们。",
    reportLink: "发送邮件",
    reportSubject: "[还有几次] 页面错误",
    reportBody: "如果能写下当时在哪个页面、做了什么，对修复会很有帮助。",
  },
});

/*
 * 마지막 안전망.
 *
 * 저장된 기록이 어떤 이유로든 깨지면 화면이 하얗게 뜨고, 새로고침해도 같은 데이터를
 * 다시 읽어 또 깨진다. 서버가 없어서 남이 고쳐 줄 수도 없다. 그래서 여기서 두 가지를
 * 준다 — 기록을 파일로 빼내는 길과, 지우고 다시 시작하는 길.
 *
 * 내보내기를 먼저 두는 이유: 깨진 기록이어도 대개는 대부분이 멀쩡하고, 지워 버리면
 * 손으로 되살릴 기회조차 사라진다.
 */
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  const t = tr(COPY);
  const [saved, setSaved] = useState(false);
  // 출시 뒤 오류를 알 길은 이것뿐이다. 오류 이름·메시지와 화면 주소만 싣고 기록은 싣지 않는다.
  // 보낼지는 사람이 메일 창에서 정한다.
  const reportHref =
    `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(t.reportSubject)}` +
    `&body=${encodeURIComponent([t.reportBody, "", "", "---", `${error.name}: ${error.message}`.slice(0, 300), ...(typeof window === "undefined" ? [] : [location.pathname, navigator.userAgent])].join("\n"))}`;

  async function save(): Promise<void> {
    try {
      let raw = recordStorage().getItem(STORAGE_KEY) ?? window.localStorage.getItem(STORAGE_KEY) ?? "{}";
      // 직접 올린 사진은 IndexedDB에 따로 있다(lib/photoStore.ts). 붙일 수 있으면 붙여서 내려받는다.
      try {
        const photos = await loadPhotos();
        const value = JSON.parse(raw);
        for (const item of [...value.people, ...value.moments]) {
          if (item && typeof item.id === "string" && !item.ownPhoto && photos.has(item.id)) item.ownPhoto = photos.get(item.id);
        }
        raw = JSON.stringify(value);
      } catch {
        // 사진을 못 붙여도 기록은 그대로 내려받는다.
      }
      const blob = new Blob([raw], { type: "application/json" });
      // APK의 WebView는 <a download>를 듣지 않는다. 설정의 내보내기와 같은 곳(문서/몇번더)에 쓴다.
      if (isNativeApp()) {
        await saveFileNatively(blob, t.fileName);
        setSaved(true);
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = t.fileName;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      // 저장소를 못 읽는 환경이면 여기서 할 수 있는 게 없다. 아래 단추는 남는다.
    }
  }

  return (
    <div className="space-y-5 py-8">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink-900">
          {t.title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-600">
          {t.body}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={reset}>
          {t.retry}
        </button>
        <button type="button" className="btn-secondary" onClick={() => void save()}>
          {t.download}
        </button>
        <button
          type="button"
          className="btn-danger ml-auto"
          onClick={async () => {
            try {
              recordStorage().removeItem(STORAGE_KEY);
              window.localStorage.removeItem(STORAGE_KEY);
            } catch {
              // 못 지워도 새로고침은 시도한다.
            }
            // 앱 파일의 사본도 지운다. 안 그러면 다시 켤 때 깨진 기록이 되살아난다(lib/nativeMirror.ts).
            await mirrorClear();
            // 첫 화면 주소로 새로 띄운다. 앱 안 서버는 다른 주소에도 첫 화면 html을 주므로 "./"는 어긋난다.
            window.location.href = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`;
          }}
        >
          {t.reset}
        </button>
      </div>

      {saved && <p className="text-sm text-ink-600" role="status">{t.saved}</p>}

      <p className="text-sm text-ink-600">
        {t.report}{" "}
        <a className="underline" href={reportHref}>
          {t.reportLink}
        </a>
      </p>
    </div>
  );
}
