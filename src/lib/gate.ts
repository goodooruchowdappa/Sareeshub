import { signInWithGoogle } from "./session";

/** Sync "is there a saved sign-in?" check, so a click can be stopped before it happens. */
export function looksSignedIn(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      if (/^sb-.*-auth-token$/.test(k) && localStorage.getItem(k)) return true;
    }
  } catch {
    /* storage blocked */
  }
  return false;
}

const COPY: Record<string, [string, string]> = {
  call: ["Sign in to call this shop", "Sign in with Google (takes 5 seconds) to see the number and call the seller directly."],
  whatsapp: ["Sign in to chat on WhatsApp", "Sign in with Google (takes 5 seconds) to message the seller directly."],
  directions: ["Sign in to get directions", "Sign in with Google (takes 5 seconds) to open directions to this shop."],
  address: ["Sign in to see the full address", "Sign in with Google (takes 5 seconds) to see the shop's full street address."],
  save: ["Sign in to save shops", "Keep your favourite shops in one place. Signing in is free."],
  default: ["Sign in to unlock", "Sign in with Google (takes 5 seconds) to contact sellers and use all features. It's free."],
};

let open = false;

/** Friendly pop-up asking a visitor to sign in. Works from Astro pages and React islands. */
export function showLoginGate(kind: string = "default") {
  if (open) return;
  open = true;
  const [title, text] = COPY[kind] ?? COPY.default;
  const wrap = document.createElement("div");
  wrap.className = "fixed inset-0 z-[200] flex items-end justify-center bg-black/45 p-3 backdrop-blur-sm sm:items-center";
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-modal", "true");
  wrap.setAttribute("aria-label", title);
  wrap.innerHTML = `
    <div class="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl">
      <div class="mx-auto grid h-12 w-12 place-items-center rounded-full bg-green-50 text-green-700">
        <svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>
      </div>
      <h2 class="mt-3 text-xl">${title}</h2>
      <p class="mt-1.5 text-sm text-muted">${text}</p>
      <button type="button" data-go class="btn-primary mt-5 w-full !py-3 text-base">Continue with Google</button>
      <button type="button" data-close class="mt-2 w-full rounded-lg py-2 text-sm text-muted hover:text-ink">Not now</button>
    </div>`;
  const close = () => {
    wrap.remove();
    open = false;
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
  wrap.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t === wrap || t.closest("[data-close]")) close();
    else if (t.closest("[data-go]")) void signInWithGoogle();
  });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(wrap);
  (wrap.querySelector("[data-go]") as HTMLElement).focus();
}

const SELECTOR = '[data-gate], a[data-track="call"], a[data-track="whatsapp"], a[data-track="directions"]';

/** One capture-phase listener for the whole site: gated buttons ask guests to sign in first. */
export function installGate() {
  // Guests don't see the phone number printed on Call buttons; it unlocks after sign-in.
  if (!looksSignedIn()) {
    document.querySelectorAll<HTMLElement>('a[data-track="call"]').forEach((a) => {
      a.childNodes.forEach((n) => {
        if (n.nodeType === 3 && n.textContent) n.textContent = n.textContent.replace(/\s*\+?\d[\d\s-]{7,}/, "");
      });
      a.querySelectorAll("span").forEach((sp) => {
        if (/^\s*\+?\d[\d\s-]{7,}\s*$/.test(sp.textContent ?? "")) sp.remove();
      });
    });
  }
  document.addEventListener(
    "click",
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(SELECTOR);
      if (!el || looksSignedIn()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      showLoginGate(el.dataset.gate || el.dataset.track || "default");
    },
    true,
  );
}
