/** Returns a safe http(s) URL, adding https:// when the scheme is missing; null for anything else (javascript:, data:, …). */
export function safeHttpUrl(input: string | null | undefined): string | null {
  const t = (input ?? "").trim();
  if (!t) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]*:\d+(\/|$)/.test(t) ? t : `https://${t.replace(/^\/\//, "")}`;
  if (!/^https?:\/\//i.test(withScheme)) return null;
  try {
    const u = new URL(withScheme);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Same-site path only ("/shops/x"); anything else becomes the fallback. */
export function safePath(input: string | null | undefined, fallback = "#"): string {
  const t = (input ?? "").trim();
  return t.startsWith("/") && !t.startsWith("//") && !t.includes("\\") ? t : fallback;
}

/** Instagram handle: letters, digits, dots and underscores only. */
export function instagramHandle(input: string | null | undefined): string | null {
  const h = (input ?? "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(h) ? h : null;
}
