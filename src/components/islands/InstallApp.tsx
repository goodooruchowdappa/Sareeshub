import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}
function isIos() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1);
}

/** "Add SareesHub to your home screen" — one tap on Android/desktop Chrome, a short guide on iPhone. */
export default function InstallApp({ variant = "banner" }: { variant?: "banner" | "link" | "top" }) {
  const [evt, setEvt] = useState<Prompt | null>(null);
  const [ios, setIos] = useState(false);
  const [help, setHelp] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (standalone()) return;
    const w = window as unknown as { __shInstall?: Prompt };
    if (w.__shInstall) setEvt(w.__shInstall);
    const onPrompt = (e: Event) => { e.preventDefault(); w.__shInstall = e as Prompt; setEvt(e as Prompt); setHidden(false); };
    const onInstalled = () => { setEvt(null); setHidden(true); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (isIos()) { setIos(true); setHidden(false); }
    if (w.__shInstall) setHidden(false);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, [variant]);

  if (hidden || (!evt && !ios)) return null;

  async function install() {
    if (evt) {
      await evt.prompt();
      await evt.userChoice.catch(() => {});
      setEvt(null);
      setHidden(true);
    } else setHelp(true);
  }

  const guideEl = help && (
    <div role="dialog" aria-label="Add to Home Screen" className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={() => setHelp(false)}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-serif text-lg text-ink">Add SareesHub to your Home Screen</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-ink/80">
          <li>Open this page in <b>Safari</b>.</li>
          <li>Tap the <b>Share</b> button (square with an arrow).</li>
          <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        </ol>
        <button type="button" onClick={() => setHelp(false)} className="mt-4 min-h-[44px] w-full rounded-xl bg-green-800 text-sm font-semibold text-white">Got it</button>
      </div>
    </div>
  );

  // Portal to <body>: the sticky header uses backdrop-blur, which would trap a fixed overlay inside it.
  const guide = guideEl && createPortal(guideEl, document.body);

  if (variant === "top") {
    return (
      <>
        <div className="flex items-center justify-center gap-3 bg-green-800 px-3 py-1.5 text-white">
          <img src="/icons/icon-192.png" alt="" width="24" height="24" className="h-6 w-6 shrink-0 rounded-md" />
          <span className="min-w-0 truncate text-xs font-semibold sm:text-sm">Get the SareesHub app</span>
          <button type="button" onClick={install} className="min-h-[32px] shrink-0 rounded-lg bg-gold-300 px-4 text-xs font-bold text-green-900 sm:text-sm">Install</button>
        </div>
        {guide}
      </>
    );
  }
  if (variant === "link") {
    return (
      <>
        <button type="button" onClick={install} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/30 px-4 text-sm font-medium text-white hover:bg-white/10">
          <span aria-hidden="true">＋</span> Add app to Home Screen
        </button>
        {guide}
      </>
    );
  }
  return (
    <>
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 border-t border-green-900 bg-green-800 shadow-[0_-2px_10px_rgba(0,0,0,0.15)] md:bottom-0">
        <div className="container-x flex items-center gap-3 py-2">
          <img src="/icons/icon-192.png" alt="" width="40" height="40" className="h-10 w-10 shrink-0 rounded-xl" />
          <p className="min-w-0 flex-1 text-sm font-semibold leading-tight text-white">Get the SareesHub app<span className="block text-xs font-normal text-white/70">Add to your Home Screen</span></p>
          <button type="button" onClick={install} className="min-h-[44px] shrink-0 rounded-xl bg-gold-300 px-5 text-sm font-bold text-green-900">Install</button>
        </div>
      </div>
      {guide}
    </>
  );
}
