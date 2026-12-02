import type { Metadata, Viewport } from "next";

import "./globals.css";
import LangRoot from "@/components/LangRoot";
import Analytics from "@/components/Analytics";
import Footer from "@/components/Footer";
import Nav from "@/components/Nav";
import PaperBackground from "@/components/PaperBackground";
import { PurchaseCheck } from "@/components/AddGate";
import BirthdayNotifier from "@/components/BirthdayNotifier";
import ServiceWorker from "@/components/ServiceWorker";
import ThemeApplier from "@/components/ThemeApplier";
import SaveWarning from "@/components/SaveWarning";
import SkipLink from "@/components/SkipLink";
import UndoBar from "@/components/UndoBar";
import { SITE_URL } from "@/lib/contact";
import { STORAGE_KEY } from "@/lib/storageKey";
import { PAPER_COUNT, WIDE_PAPER_COUNT } from "@/lib/paper";
import { THEME_COLOR } from "@/lib/themeColor";
import { GOATCOUNTER_CODE } from "@/lib/analytics";
import { LANGS } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "몇번더",
  description:
    "남은 시간과 남은 만남을 횟수로 계산합니다. 알림이 아니라 계획을 돕는 계산기.",
  // iOS는 manifest의 display를 무시하므로 따로 알려 줘야 전체 화면으로 열린다.
  appleWebApp: { capable: true, title: "몇번더", statusBarStyle: "default" },
  // 메신저에 링크를 붙였을 때 뜨는 미리보기. 그림은 scripts/og-image.mjs로 만든다.
  // 메신저는 절대 주소만 읽으므로 하위 경로까지 붙은 SITE_URL을 바탕으로 둔다.
  metadataBase: new URL(`https://${SITE_URL}/`),
  openGraph: {
    type: "website",
    siteName: "몇번더",
    title: "어머니와 남은 저녁 식사, 몇 번일까요?",
    description: "만나는 횟수로 세어 보는 남은 시간. 계산도 기록도 이 기기 안에만 남습니다.",
    images: [{ url: "og.jpg", width: 1200, height: 630, alt: "저녁상이 차려진 부엌 식탁" }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  /*
   * 화면 구석까지 쓴다. 이게 있어야 env(safe-area-inset-*)가 실제 값을 낸다.
   * APK에서 웹뷰를 상태바 밑까지 넓히기 때문에(lib/nativeStatusBar.ts), 그 영역을
   * 페이지가 직접 칠하고 내용은 안전 영역 안으로 밀어야 한다.
   * 인셋이 없는 기기에서는 전부 0이라 아무것도 달라지지 않는다.
   */
  viewportFit: "cover",
  /*
   * 상태바 색.
   *
   * 예전에는 prefers-color-scheme으로 두 개를 깔았다. 그런데 그건 **기기 설정**이라,
   * 앱 안에서 어둡게를 골라도 폰이 밝은 쪽이면 상태바만 흰 띠로 남았다.
   * 이 앱은 자기 테마 설정을 따로 가지고 있으므로, 태그 하나만 두고 실제로 칠해진
   * 테마에 맞춰 자바스크립트가 고친다(lib/themeColor.ts).
   */
  themeColor: THEME_COLOR.light,
};

/**
 * 화면이 그려지기 전에 테마와 글씨 크기를 정한다. React가 붙기를 기다리면 밝은 화면이 한 번
 * 번쩍인 뒤에 어두워진다. 저장소를 못 읽는 환경에서도 앱은 떠야 하므로 통째로 감쌌다.
 */
const THEME_SCRIPT = `
(function () {
  try {
    // 웹 체험판은 이 창(sessionStorage)에, 앱은 localStorage에 둔다(lib/storageKey.ts). 옮겨 오기 전의 옛 웹 기록도 본다.
    var raw = sessionStorage.getItem(${JSON.stringify(STORAGE_KEY)}) || localStorage.getItem(${JSON.stringify(STORAGE_KEY)});
    var settings = raw ? JSON.parse(raw).settings || {} : {};
    var theme = raw ? settings.theme : "system";
    // 글씨 크기도 그리기 전에 정한다. 늦으면 작은 글씨로 한 번 그렸다가 커지며 화면이 출렁인다.
    if (settings.textSize === "large" || settings.textSize === "xlarge") document.documentElement.dataset.text = settings.textSize;
    var dark = theme === "dark" ||
      ((theme === "system" || !theme) &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    if (dark) document.documentElement.classList.add("dark");
    // 고른 언어(없으면 기기 언어, lib/i18n.ts detectLang과 같은 규칙)가 한국어가 아니면
    // LangRoot가 넘어갈 때까지 가려 둔다. 앱이 끝내 안 뜨더라도 2초 뒤에는 보인다.
    var langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    var lang = settings.language;
    for (var i = 0; !lang && i < langs.length; i++) {
      var base = String(langs[i]).toLowerCase().split("-")[0];
      if (${JSON.stringify(LANGS.map((l) => l.value))}.indexOf(base) >= 0) lang = base;
    }
    if ((lang || "en") !== "ko") {
      document.documentElement.dataset.langWait = "";
      setTimeout(function () { delete document.documentElement.dataset.langWait; }, 2000);
    }
    // 화면이 그려지기 전에 상태바 색까지 맞춘다. 나중에 고치면 흰 띠가 한 번 번쩍인다.
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? ${JSON.stringify(THEME_COLOR.dark)} : ${JSON.stringify(THEME_COLOR.light)});
  } catch (e) {}
  // 배경 종이도 그리기 전에 한 장 골라 둔다(lib/paper.ts와 같은 규칙).
  var paper = 1 + Math.floor(Math.random() * ${PAPER_COUNT});
  document.documentElement.dataset.paper = String(paper);
  document.documentElement.style.setProperty("--paper", 'url("${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/paper/paper-' + paper + '.webp")');
  document.documentElement.style.setProperty("--paper-wide", 'url("${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/paper/paper-wide-' + (((paper - 1) % ${WIDE_PAPER_COUNT}) + 1) + '.webp")');
  // 편지는 구김 없이 얼룩만 진 종이 한 장(scripts/stained-paper.mjs).
  document.documentElement.style.setProperty("--letter-paper", 'url("${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/paper/letter.webp")');
  // 첫 화면 내 카드(엽서)에 얹는 구김. 가장 많이 구겨진 종이의 그늘만 쓴다.
  document.documentElement.style.setProperty("--crumple", 'url("${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/paper/paper-5.webp")');
})();
`;

/*
 * 두 번째 잠금장치. 혹시 남이 짠 코드가 끼어들어도 기록을 다른 곳으로 못 보내게,
 * 연결은 이 사이트와 방문자 집계 한 곳으로만 묶는다. 인라인 스크립트는 Next가
 * 정적 내보내기에 직접 심으므로 막을 수 없다. 개발 서버는 eval·웹소켓을 써서 운영 빌드에만 건다.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${GOATCOUNTER_CODE ? ` https://${GOATCOUNTER_CODE}.goatcounter.com` : ""}`,
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        {process.env.NODE_ENV === "production" && <meta httpEquiv="Content-Security-Policy" content={CSP} />}
        {/* 명조 글꼴(사진 아래 글씨). 기기마다 다른 명조 대신 같은 글꼴로 보이게 한다. 못 받으면 기기 명조로 넘어간다. */}
        <link rel="stylesheet" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/fonts/nanum-myeongjo/font.css`} />
        {/* 손글씨(첫 화면 큰 문장). 못 받으면 명조로 넘어간다. */}
        <link rel="stylesheet" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/fonts/east-sea-dokdo/font.css`} />
      </head>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <ThemeApplier />
        <PaperBackground />
        <Analytics />
        <ServiceWorker />
        <LangRoot>
          <SkipLink />
          {/* 언어가 정해진 뒤에 알림 문구를 만들도록 LangRoot 안에 둔다. */}
          <BirthdayNotifier />
          <PurchaseCheck />
          <Nav />
          <SaveWarning />
          {/* 아래쪽 시스템 바(제스처 막대)에 마지막 단추가 가리지 않도록 더 준다. */}
          <main
            id="main"
            className="mx-auto max-w-3xl px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] has-[[data-deck]]:py-0"
          >
            {children}
          </main>
          <Footer />
          <UndoBar />
        </LangRoot>
      </body>
    </html>
  );
}
