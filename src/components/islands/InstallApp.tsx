import { useEffect, useState } from "react";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const KEY = "sh_install_dismissed";

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}
function isIos() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1);
}

/** "Add SareesHub to your home screen" — one tap on Android/desktop Chrome, a short guide on iPhone. */
export default function InstallApp({ variant = "banner" }: { variant?: "banner" | "link" }) {
  const [evt, setEvt] = useState<Prompt | null>(null);
  const [ios, setIos] = useState(false);
  const [help, setHelp] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (standalone()) return;
    let dismissed = false;
    try { dismissed = variant === "banner" && !!localStorage.getItem(KEY); } catch { /* private mode */ }
    if (dismissed) return;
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
  function dismiss() {
    try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ }
    setHidden(true);
  }

  const guide = help && (
    <div role="dialog" aria-label="Add to Home Screen" className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={() => setHelp(false)}>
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
    <section className="container-x pt-5" aria-label="Install app">
      <div className="flex items-center gap-3 rounded-2xl border border-green-200 bg-green-50 p-3 sm:p-4">
        <img src="/icons/icon-192.png" alt="" width="44" height="44" className="h-11 w-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-green-900">Get the SareesHub app</p>
          <p className="text-xs text-green-900/70">Open shops and sarees in one tap from your Home Screen.</p>
        </div>
        <button type="button" onClick={install} className="min-h-[44px] shrink-0 rounded-xl bg-green-800 px-4 text-sm font-semibold text-white">Add</button>
        <button type="button" onClick={dismiss} aria-label="Dismiss" className="-mr-1 flex h-11 w-9 shrink-0 items-center justify-center text-green-900/60">✕</button>
      </div>
      {guide}
    </section>
  );
}
