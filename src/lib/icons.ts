/** Simple line icons (24x24 stroke paths) used instead of emoji so the look is the same on every phone. */
export const ICON: Record<string, string> = {
  camera: "M4 8h3l2-3h6l2 3h3v11H4V8Zm8 9a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  pin: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  chat: "M4 5h16v11H9l-5 4V5Z",
  handshake: "M3 12l4-4 4 2 4-2 6 5-4 4-3-1-3 2-4-3-4-3Z",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2Z",
  tag: "M3 12V4h8l10 10-8 8L3 12Zm5-5h.01",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z",
  rocket: "M5 19c0-3 2-5 4-6l4 4c-1 2-3 4-6 4l-2-2Zm4-6c1-5 5-9 11-9 0 6-4 10-9 11M14 9h.01",
};
export const iconSvg = (name: string) =>
  `<svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[name]}"/></svg>`;
