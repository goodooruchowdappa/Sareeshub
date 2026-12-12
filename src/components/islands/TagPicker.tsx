import { useEffect, useMemo, useRef, useState } from "react";
import { rpc, supabase } from "../../lib/supabase";
import { api } from "../../lib/checkout";
import { TAG_CATEGORIES, categoryLabel } from "../../lib/config";
import type { TagRef } from "../../lib/types";

let cache: Promise<TagRef[]> | null = null;
const loadTags = () => (cache ??= rpc<TagRef[]>(supabase(), "list_tags"));

type Props = {
  value: TagRef[];
  onChange: (v: TagRef[]) => void;
  max: number;
  label: string;
  hint?: string;
  /** Limit which categories are offered (e.g. shops don't need "occasion"). */
  categories?: string[];
  /** Storage path of the first saree photo. When set, a "Suggest from photo" button appears. */
  photo?: string | null;
};

/** Search-as-you-type tag box: type a word, pick from the list. No giant wall of tags. */
export default function TagPicker({ value, onChange, max, label, hint, categories, photo }: Props) {
  const [all, setAll] = useState<TagRef[]>([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [newCat, setNewCat] = useState("fabric");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sugBusy, setSugBusy] = useState(false);
  const [sug, setSug] = useState<TagRef[]>([]);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadTags().then(setAll).catch(() => setErr("Couldn't load tags."));
  }, []);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const chosen = new Set(value.map((t) => t.id));
  const needle = q.trim().toLowerCase();
  const pool = useMemo(() => all.filter((t) => !categories || categories.includes(t.category)), [all, categories]);
  const results = useMemo(() => {
    const free = pool.filter((t) => !chosen.has(t.id));
    if (!needle) return free.filter((t) => t.is_default).slice(0, 8); // a short "popular" list while the box is empty
    const starts = free.filter((t) => t.name.toLowerCase().startsWith(needle));
    const has = free.filter((t) => !t.name.toLowerCase().startsWith(needle) && t.name.toLowerCase().includes(needle));
    return [...starts, ...has].slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, needle, value]);
  const exact = all.some((t) => t.name.toLowerCase() === needle);
  const canCreate = needle.length >= 2 && !exact;

  function add(t: TagRef) {
    setErr(null);
    if (chosen.has(t.id)) return;
    if (value.length >= max) return setErr(`You can choose up to ${max} tags.`);
    onChange([...value, t]);
    setQ("");
    setActive(0);
  }
  const remove = (t: TagRef) => onChange(value.filter((x) => x.id !== t.id));

  async function create() {
    setBusy(true);
    setErr(null);
    try {
      const t = await rpc<TagRef & { created: boolean }>(supabase(), "create_tag", { p_name: q, p_category: newCat });
      if (!all.some((x) => x.id === t.id)) {
        const next = [...all, t];
        setAll(next);
        cache = Promise.resolve(next);
      }
      add(t);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't create tag.");
    } finally {
      setBusy(false);
    }
  }

  async function suggest() {
    if (!photo) return;
    setSugBusy(true);
    setErr(null);
    try {
      const r = await api<{ tags: string[] }>("/api/suggest-tags", { image: photo });
      const byName = new Map(all.map((t) => [t.name.toLowerCase(), t]));
      const found = r.tags.map((n) => byName.get(n.toLowerCase())).filter((t): t is TagRef => !!t && !chosen.has(t.id));
      setSug(found);
      if (found.length === 0) setErr("No new suggestions for this photo. Search for tags above.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't get suggestions.");
    } finally {
      setSugBusy(false);
    }
  }

  function onKey(e: React.KeyboardEvent) {
    const n = results.length;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (n ? (a + 1) % n : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (n ? (a - 1 + n) % n : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (results[active]) add(results[active]);
      else if (canCreate) void create();
    } else if (e.key === "Escape") setOpen(false);
  }

  return (
    <div ref={box}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="label !mb-0">
          {label} <span className="normal-case tracking-normal text-muted">({value.length}/{max})</span>
        </p>
        {photo && (
          <button type="button" className="btn-outline !px-3 !py-1.5 !text-xs" onClick={suggest} disabled={sugBusy}>
            {sugBusy ? "Looking at your photo…" : "✨ Suggest 5 tags from photo"}
          </button>
        )}
      </div>
      {hint && <p className="mb-2 mt-0.5 text-xs text-muted">{hint}</p>}

      {sug.length > 0 && (
        <div className="mb-2 rounded-xl bg-gold-100/60 p-2.5">
          <p className="text-xs font-semibold text-gold-700">Suggested from your photo — tap to add</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {sug.map((t) => (
              <button type="button" key={t.id} className="chip" onClick={() => { add(t); setSug((s) => s.filter((x) => x.id !== t.id)); }}>
                + {t.name}
              </button>
            ))}
            <button type="button" className="chip chip-active" onClick={() => { sug.slice(0, max - value.length).forEach((t) => chosen.add(t.id)); onChange([...value, ...sug.slice(0, max - value.length)]); setSug([]); }}>
              Add all
            </button>
          </div>
        </div>
      )}

      {value.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {value.map((t) => (
            <button type="button" key={t.id} className="chip chip-active" onClick={() => remove(t)} aria-label={`Remove ${t.name}`}>
              {t.name} ✕
            </button>
          ))}
        </div>
      )}

      <div className="relative">
        <input
          className="input"
          role="combobox"
          aria-expanded={open}
          aria-controls="tag-list"
          aria-autocomplete="list"
          autoComplete="off"
          placeholder="Type to search: pattu, Dharmavaram, bridal…"
          value={q}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onKeyDown={onKey}
        />
        {open && (results.length > 0 || canCreate) && (
          <ul id="tag-list" role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-lg">
            {!needle && <li className="px-3 pb-1 pt-1.5 text-xs font-semibold text-muted">Popular — or start typing</li>}
            {results.map((t, i) => (
              <li key={t.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-base ${i === active ? "bg-sand" : "hover:bg-sand"}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => add(t)}
                >
                  <span>{t.name}</span>
                  <span className="text-xs text-muted">{categoryLabel(t.category)}</span>
                </button>
              </li>
            ))}
            {canCreate && (
              <li className="mt-1 flex flex-wrap items-center gap-2 border-t border-line px-3 py-2 text-sm">
                <span>Not in the list? Add “<strong>{q.trim()}</strong>” as</span>
                <select className="input !w-auto !py-1" value={newCat} onChange={(e) => setNewCat(e.target.value)} aria-label="Tag type">
                  {TAG_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
                <button type="button" className="btn-primary !py-1.5" onClick={create} disabled={busy}>
                  {busy ? "Adding…" : "Add"}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      {err && <p className="mt-2 text-xs text-brand-700">{err}</p>}
    </div>
  );
}
