"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import type {
  ReportData,
  ComponentGroup,
  ColorToken,
  CssVarEntry,
  GradientToken,
  LayoutData,
} from "@/lib/types";
import { COMPONENT_SECTIONS, TOKEN_SECTIONS, slugId, type LedgerSection } from "@/lib/ledger";
import Link from "next/link";
import { LogoMark, Wordmark } from "./Masthead";

/* ─── Helpers ──────────────────────────────────────────────────── */

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const CATEGORY_LABELS: Record<string, string> = {
  color: "Colors", colours: "Colors", fg: "Foreground", bg: "Background", background: "Background",
  text: "Typography", font: "Typography", type: "Typography", size: "Sizing",
  space: "Spacing", spacing: "Spacing", spacer: "Spacing", gap: "Spacing",
  radius: "Radius", rounded: "Radius", shadow: "Shadows", elevation: "Shadows",
  border: "Borders", stroke: "Borders", motion: "Motion", duration: "Motion", transition: "Motion", ease: "Motion",
  z: "Z-Index", layer: "Z-Index", breakpoint: "Breakpoints", screen: "Breakpoints", blade: "Layout", grid: "Layout",
};

const CSS_VAR_GROUP_ORDER = [
  "Colors", "Background", "Foreground", "Typography", "Spacing", "Radius",
  "Shadows", "Borders", "Motion", "Z-Index", "Layout", "Breakpoints",
] as const;

const THIRD_PARTY_PREFIXES = [
  "--osano-", "--cookieconsent-", "--onetrust-", "--intercom-", "--hubspot-", "--drift-", "--zendesk-", "--gtm-",
];
const isThirdParty = (name: string) => THIRD_PARTY_PREFIXES.some((p) => name.startsWith(p));

function cssVarCategorySegment(name: string): string {
  const n = name.trim();
  if (!n.startsWith("--")) return "other";
  const rest = n.slice(2);
  const dash = rest.indexOf("-");
  return (dash === -1 ? rest : rest.slice(0, dash)).toLowerCase() || "other";
}

function groupCssVars(entries: CssVarEntry[]) {
  const firstParty = entries.filter((e) => !isThirdParty(e.name));
  const thirdParty = entries.filter((e) => isThirdParty(e.name));
  const byLabel = new Map<string, CssVarEntry[]>();
  for (const e of firstParty) {
    const seg = cssVarCategorySegment(e.name);
    const label = CATEGORY_LABELS[seg] ?? seg.charAt(0).toUpperCase() + seg.slice(1);
    if (!byLabel.has(label)) byLabel.set(label, []);
    byLabel.get(label)!.push(e);
  }
  const labels = [...byLabel.keys()];
  const ordered = [
    ...CSS_VAR_GROUP_ORDER.filter((g) => labels.includes(g)),
    ...labels.filter((l) => !(CSS_VAR_GROUP_ORDER as readonly string[]).includes(l)).sort((a, b) => a.localeCompare(b)),
  ];
  const groups: { label: string; rows: CssVarEntry[]; note?: string }[] = ordered.map((label) => ({
    label,
    rows: [...(byLabel.get(label) ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
  }));
  if (thirdParty.length > 0) {
    groups.push({
      label: "Third party",
      rows: [...thirdParty].sort((a, b) => a.name.localeCompare(b.name)),
      note: "from analytics, consent and chat scripts",
    });
  }
  return groups;
}

const looksLikeColor = (v: string) => /^(#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\()/i.test(v.trim());
const isVarRef = (v: string) => v.trim().startsWith("var(");

function hexToRgb(hex: string) {
  let h = hex.replace("#", "");
  if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join("");
  h = h.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}

function getColorCategory(hex: string, usages: string[]): string {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const s = max === min ? 0 : l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);

  if (usages.length > 0 && usages.every((u) => u === "border" || u === "outline")) return "Borders";
  if (usages.includes("background") && l > 0.85) return "Backgrounds";
  if (l > 0.92) return "Backgrounds";
  if (usages.includes("text") && l < 0.15) return "Text";
  if (l < 0.08) return "Text";
  if (s < 0.12) return "Neutrals";
  if (s > 0.25 && l > 0.1 && l < 0.9) return "Brand";
  if (usages.includes("background")) return "Backgrounds";
  if (usages.includes("text")) return "Text";
  return "Other";
}

const COLOR_CATEGORY_ORDER = ["Brand", "Neutrals", "Backgrounds", "Text", "Borders", "Other"];

const BREAKPOINT_GROUPS = [
  { label: "Mobile", min: 0, max: 767 },
  { label: "Tablet", min: 768, max: 1023 },
  { label: "Desktop", min: 1024, max: 1439 },
  { label: "Wide", min: 1440, max: Infinity },
] as const;

function breakpointValues(breakpoints: string[]) {
  return [...new Set(
    breakpoints
      .map((b) => parseInt(String(b).replace(/px/gi, "").trim(), 10))
      .filter((n) => !isNaN(n)),
  )].sort((a, b) => a - b);
}

function layoutCount(layout: LayoutData | undefined) {
  if (!layout) return 0;
  return layout.containers.length + layout.tokens.filter((t) => t.count > 1).length;
}

/* ─── Copy to clipboard (shared) ───────────────────────────────── */

const CopyContext = createContext<(value: string, label?: string) => void>(() => {});
const useCopy = () => useContext(CopyContext);

/* ─── Long tables collapse past a limit (print always shows all) ─ */

function useClip(total: number, limit = 12) {
  const [open, setOpen] = useState(false);
  const clipped = (i: number) => (!open && i >= limit ? "is-clipped" : undefined);
  const toggle =
    total > limit ? (
      <button type="button" className="more no-print" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? "Show fewer" : `Show all ${total}`}
      </button>
    ) : null;
  return { clipped, toggle };
}

/* ─── Section card ─────────────────────────────────────────────── */

function Section({
  section,
  count,
  unit,
  flush,
  num,
  children,
}: {
  section: LedgerSection;
  count: number;
  unit: string;
  flush?: boolean;
  num: number;
  children: ReactNode;
}) {
  const nil = count === 0;
  return (
    <section id={section.id} className={`sec${nil ? " sec--nil" : ""}`} aria-labelledby={`${section.id}-title`}>
      <header className="sec__head">
        <span className="sec__num" aria-hidden="true">{String(num).padStart(2, "0")}</span>
        <h3 className="sec__title" id={`${section.id}-title`}>{section.label}</h3>
        <span className="sec__count">{nil ? "None found" : unit}</span>
      </header>
      {!nil && <div className={`sec__body${flush ? " sec__body--flush" : ""}`}>{children}</div>}
    </section>
  );
}

/* ─── Colors ───────────────────────────────────────────────────── */

function Colors({ colors }: { colors: ColorToken[] }) {
  const copy = useCopy();
  const groups = useMemo(() => {
    const map = new Map<string, ColorToken[]>(COLOR_CATEGORY_ORDER.map((c) => [c, []]));
    for (const c of colors) map.get(getColorCategory(c.hex, c.usages))!.push(c);
    return COLOR_CATEGORY_ORDER.map((cat) => [cat, map.get(cat)!] as const).filter(([, list]) => list.length > 0);
  }, [colors]);

  return (
    <div className="stack">
      {groups.map(([cat, list]) => (
        <div key={cat}>
          <div className="subhead"><span>{cat}</span><span>{list.length}</span></div>
          <div className="swatch-grid">
            {list.map((c) => (
              <button key={c.hex} type="button" className="swatch" onClick={() => copy(c.hex)} title={`Copy ${c.hex}`}>
                <span className="swatch__chip" style={{ background: c.hex }}>
                  <span className="swatch__copy">Copy</span>
                </span>
                <span className="swatch__hex">{c.hex}</span>
                <span className="swatch__meta">
                  <span>{c.usages.slice(0, 2).join(", ") || "—"}</span>
                  <span>{c.count}×</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ─── Typography ───────────────────────────────────────────────── */

function Typography({ fonts }: { fonts: ReportData["dna"]["fonts"] }) {
  return (
    <div>
      {fonts.map((f) => {
        const scale = [...(f.scale ?? [])].sort((a, b) => (parseFloat(b.size) || 0) - (parseFloat(a.size) || 0));
        return (
          <div className="family" key={f.family}>
            <div className="family__head">
              <span className="family__name">{f.family}</span>
              <span className="family__meta">
                {plural(f.weights.length, "weight")} ({f.weights.join(", ")}) · {plural(scale.length, "size")} · {f.count} uses
              </span>
            </div>
            {scale.length > 0 && (
              <div className="specimens">
                {scale.slice(0, 8).map((row) => {
                  const n = parseFloat(row.size);
                  const px = !isNaN(n) && n > 0 ? n : 16;
                  return (
                    <div className="specimen" key={row.size}>
                      <span
                        className="specimen__glyph"
                        style={{ fontFamily: `'${f.family}', var(--sans)`, fontSize: Math.max(Math.min(px, 64), 13) }}
                      >
                        Ag
                      </span>
                      <span className="specimen__size">{row.size}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {scale.length > 0 && <TypeScaleTable scale={scale} />}
          </div>
        );
      })}
    </div>
  );
}

function TypeScaleTable({ scale }: { scale: ReportData["dna"]["fonts"][number]["scale"] }) {
  const { clipped, toggle } = useClip(scale.length, 8);
  return (
    <>
      <table className="table">
        <thead>
          <tr><th>Size</th><th>Line height</th><th>Letter spacing</th></tr>
        </thead>
        <tbody>
          {scale.map((row, i) => (
            <tr key={`${row.size}-${i}`} className={clipped(i)}>
              <td className="mono">{row.size}</td>
              <td className={`mono${row.lineHeight ? "" : " muted"}`}>{row.lineHeight ?? "—"}</td>
              <td className={`mono${row.letterSpacing ? "" : " muted"}`}>{row.letterSpacing ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {toggle}
    </>
  );
}

/* ─── Spacing ──────────────────────────────────────────────────── */

const SPACE_MAX = 96;

/** Each value drawn as a square at actual size; shade = how often it's used. */
function Spacing({ spacing }: { spacing: ReportData["dna"]["spacing"] }) {
  const copy = useCopy();
  const rows = useMemo(
    () => [...spacing].sort((a, b) => (parseFloat(a.value) || 0) - (parseFloat(b.value) || 0)),
    [spacing],
  );
  const maxCount = Math.max(1, ...rows.map((s) => s.count));
  const pxOf = (v: string) => (/px$/i.test(v.trim()) ? parseFloat(v) : NaN);
  const maxPx = Math.max(1, ...rows.map((s) => pxOf(s.value)).filter((n) => Number.isFinite(n) && n <= SPACE_MAX));
  // Small scales are magnified (up to 4×) so they stay readable; the note says so.
  const zoom = Math.max(1, Math.min(4, Math.floor(SPACE_MAX / maxPx)));
  const stage = Math.min(SPACE_MAX, maxPx * zoom);
  return (
    <>
      <p className="scale-note">
        {zoom > 1 ? `Drawn at ${zoom}× actual size` : "Drawn at actual size"}. Darker squares are used more often.
      </p>
      <div className="space-scale" style={{ ["--stage" as string]: `${stage}px` }}>
        {rows.map((s) => {
          const px = pxOf(s.value);
          const measurable = Number.isFinite(px) && px > 0;
          const size = measurable ? Math.min(px * zoom, SPACE_MAX) : 16;
          const weight = 0.18 + 0.62 * Math.sqrt(s.count / maxCount);
          return (
            <button
              key={s.value}
              type="button"
              className="space"
              onClick={() => copy(s.value)}
              title={`${s.value} · used ${s.count}×${px > SPACE_MAX ? " · shown at 96px" : ""}`}
            >
              <span className="space__stage">
                <span
                  className="space__box"
                  data-over={px > SPACE_MAX ? "" : undefined}
                  data-unmeasured={measurable ? undefined : ""}
                  style={{ width: size, height: size, ["--w" as string]: weight }}
                />
              </span>
              <span className="space__value">{s.value}</span>
              <span className="space__uses">{s.count}×</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/* ─── Radii ────────────────────────────────────────────────────── */

function Radii({ radii }: { radii: ReportData["dna"]["radii"] }) {
  const copy = useCopy();
  return (
    <div className="tiles">
      {radii.map((r) => (
        <button key={r.value} type="button" className="tile" onClick={() => copy(r.value)} title={`Copy ${r.value}`}>
          <span className="tile__stage">
            <span className="radius-shape" style={{ borderRadius: r.value }} />
          </span>
          <span className="tile__cap">
            <span className="tile__value">{r.value}</span>
            <span className="tile__count">{r.count}×</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/* ─── Shadows ──────────────────────────────────────────────────── */

function Shadows({ shadows }: { shadows: ReportData["dna"]["shadows"] }) {
  const copy = useCopy();
  return (
    <div className="tiles tiles--wide">
      {shadows.map((sh, i) => (
        <button key={i} type="button" className="tile" onClick={() => copy(sh.value, "box-shadow")} title={sh.value}>
          <span className="tile__stage tile__stage--shadow">
            <span className="shadow-card" style={{ boxShadow: sh.value }} />
          </span>
          <span className="tile__cap">
            <span className="tile__value tile__value--wrap">
              {sh.value.length > 64 ? `${sh.value.slice(0, 64)}…` : sh.value}
            </span>
            <span className="tile__count">{sh.count}×</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/* ─── Gradients ────────────────────────────────────────────────── */

/** Parse a hex or rgb()/rgba() stop into [r, g, b, a]; null when unknown. */
function parseStop(c: string): [number, number, number, number] | null {
  const v = c.trim().toLowerCase();
  if (v === "transparent") return [0, 0, 0, 0];
  const hex = v.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4) h = h.split("").map((x) => x + x).join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const rgb = v.match(/^rgba?\(([^)]+)\)$/);
  if (rgb) {
    const parts = rgb[1].split(/[\s,\/]+/).filter(Boolean).map((x) => (x.endsWith("%") ? parseFloat(x) / 100 : parseFloat(x)));
    if (parts.length < 3 || parts.slice(0, 3).some((x) => !Number.isFinite(x))) return null;
    return [parts[0], parts[1], parts[2], Number.isFinite(parts[3]) ? parts[3] : 1];
  }
  return null;
}

/** Light gradients (often white fading out) vanish on a light page, so they get a dark stage. */
function isLightGradient(colors: string[]): boolean {
  let lum = 0;
  let weight = 0;
  for (const c of colors) {
    const s = parseStop(c);
    if (!s || s[3] <= 0) continue;
    const [r, g, b, a] = s;
    lum += ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * a;
    weight += a;
  }
  return weight > 0 && lum / weight > 0.62;
}

function Gradients({ gradients }: { gradients: GradientToken[] }) {
  const copy = useCopy();
  return (
    <div className="tiles tiles--xl">
      {gradients.map((g, i) => (
        <button
          key={`${g.value.slice(0, 80)}-${i}`}
          type="button"
          className="tile"
          onClick={() => copy(g.value, "gradient")}
          title="Copy gradient"
        >
          <span className="tile__stage tile__stage--gradient" data-tone={isLightGradient(g.colors ?? []) ? "dark" : undefined}>
            <span className="gradient-strip" style={{ backgroundImage: g.value }} />
          </span>
          <span className="tile__cap">
            <span className="tile__value" style={{ textTransform: "capitalize" }}>{g.type}</span>
            <span className="tile__count">{g.count}×</span>
          </span>
          {(g.colors ?? []).length > 0 && (
            <span className="gradient-stops">
              {g.colors.map((c, j) => (
                <span className="chip" key={`${c}-${j}`}>
                  <span className="chip__dot" style={{ background: c }} />
                  {c.length > 18 ? `${c.slice(0, 18)}…` : c}
                </span>
              ))}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ─── Layout ───────────────────────────────────────────────────── */

function Layout({ layout }: { layout: LayoutData }) {
  const patterns = layout.tokens.filter((t) => t.count > 1);
  return (
    <>
      <div className="flags">
        <span className="flag" data-on={layout.usesGrid ? "" : undefined}>
          CSS Grid {layout.usesGrid ? "used" : "not used"}
        </span>
        <span className="flag" data-on={layout.usesFlex ? "" : undefined}>
          Flexbox {layout.usesFlex ? "used" : "not used"}
        </span>
      </div>

      <div className="stack">
        {layout.containers.length > 0 && (
          <div>
            <div className="subhead"><span>Max-width containers</span><span>{layout.containers.length}</span></div>
            <div className="chips">
              {layout.containers.map((c) => (
                <span className="chip" key={c.value}>{c.value} <i>{c.count}×</i></span>
              ))}
            </div>
          </div>
        )}

        {patterns.length > 0 && (
          <div>
            <div className="subhead"><span>Repeated layout patterns</span><span>{patterns.length}</span></div>
            <LayoutPatterns patterns={patterns} />
          </div>
        )}
      </div>
    </>
  );
}

function LayoutPatterns({ patterns }: { patterns: LayoutData["tokens"] }) {
  const { clipped, toggle } = useClip(patterns.length, 10);
  return (
    <>
      <table className="table">
        <thead>
          <tr>
            <th>Type</th>
            <th>Selector</th>
            <th className="hide-sm">Columns</th>
            <th>Gap</th>
            <th className="r">Uses</th>
          </tr>
        </thead>
        <tbody>
          {patterns.map((row, i) => (
            <tr key={`${row.type}-${row.selector}-${row.gap}-${i}`} className={clipped(i)}>
              <td><span className="type-tag">{row.type}</span></td>
              <td className="mono">{row.selector}</td>
              <td className={`mono hide-sm${row.columns == null ? " muted" : ""}`}>
                {row.type === "grid" && row.columns != null ? row.columns : "—"}
              </td>
              <td className={`mono${row.gap?.trim() ? "" : " muted"}`}>{row.gap?.trim() || "—"}</td>
              <td className="r">{row.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {toggle}
    </>
  );
}

/* ─── Breakpoints ──────────────────────────────────────────────── */

function Breakpoints({ values }: { values: number[] }) {
  const end = Math.max(1920, (values[values.length - 1] ?? 0) + 120);
  const pct = (n: number) => `${(Math.min(n, end) / end) * 100}%`;
  return (
    <>
      <div className="ruler" aria-hidden="true">
        {BREAKPOINT_GROUPS.map((g) => (
          <span
            key={g.label}
            className="ruler__band"
            style={{ left: pct(g.min), width: `calc(${pct(Math.min(g.max + 1, end))} - ${pct(g.min)})` }}
          >
            {g.label}
          </span>
        ))}
        {values.map((v) => (
          <span key={v} className="ruler__tick" style={{ left: pct(v) }} title={`${v}px`} />
        ))}
      </div>
      <div className="ruler__scale" aria-hidden="true">
        {[0, 768, 1024, 1440, end].map((n) => (
          <span key={n} style={{ left: pct(n) }}>{n}</span>
        ))}
      </div>

      <div className="cells">
        {BREAKPOINT_GROUPS.map((g) => {
          const list = values.filter((v) => v >= g.min && v <= g.max);
          return (
            <div className="cell" key={g.label} data-nil={list.length === 0 ? "" : undefined}>
              <div className="cell__head"><span>{g.label}</span><span>{list.length}</span></div>
              {list.length > 0 ? (
                <div className="chips">{list.map((v) => <span className="chip" key={v}>{v}px</span>)}</div>
              ) : (
                <span className="cell__nil">None</span>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ─── Z-index ──────────────────────────────────────────────────── */

function ZIndex({ values }: { values: string[] }) {
  return (
    <div className="chips">
      {values.map((z) => <span className="chip" key={z}>{z}</span>)}
    </div>
  );
}

/* ─── CSS variables ────────────────────────────────────────────── */

function CssVariables({ cssVars }: { cssVars: CssVarEntry[] }) {
  const groups = useMemo(() => groupCssVars(cssVars), [cssVars]);
  return (
    <div className="stack">
      {groups.map((g) => (g.rows.length === 0 ? null : <CssVarGroup key={g.label} {...g} />))}
    </div>
  );
}

function CssVarGroup({ label, rows, note }: { label: string; rows: CssVarEntry[]; note?: string }) {
  const copy = useCopy();
  const { clipped, toggle } = useClip(rows.length, 10);
  return (
    <div>
      <div className="subhead">
        <span>{label}{note && <small> · {note}</small>}</span>
        <span>{rows.length}</span>
      </div>
      <table className="table">
        <thead>
          <tr><th style={{ width: "50%" }}>Name</th><th>Value</th></tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.name} className={clipped(i)}>
              <td className="mono">
                <span className="copyable" onClick={() => copy(`var(${row.name})`)} title="Copy var()">{row.name}</span>
              </td>
              <td className={`mono${isVarRef(row.value) ? " muted" : ""}`}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  {looksLikeColor(row.value) && !isVarRef(row.value) && (
                    <span className="dot" style={{ background: row.value }} />
                  )}
                  <span className="copyable" onClick={() => copy(row.value)} title="Copy value">{row.value}</span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {toggle}
    </div>
  );
}

/* ─── Components ───────────────────────────────────────────────── */

function Components({ group }: { group: ComponentGroup }) {
  return (
    <div className="comp-grid">
      {group.clusters.map((cluster, ci) => {
        const item = cluster[0];
        if (!item) return null;
        return (
          <figure className="comp" key={ci}>
            <div className="comp__shot">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`data:image/png;base64,${item.screenshot}`} alt={item.text || item.tag} />
            </div>
            <figcaption className="comp__cap">
              <span className="comp__tag">&lt;{item.tag}&gt;</span>
              <span className="comp__text">{item.text || ""}</span>
              <span className="comp__n" title={`${cluster.length} similar on the page`}>{cluster.length}×</span>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

function Icons({ group }: { group: ComponentGroup }) {
  return (
    <div className="stack">
      {group.clusters.map((cluster, ci) => {
        const label = cluster[0]?.styles.iconSizeBucket ?? `Set ${ci + 1}`;
        return (
          <div key={`${label}-${ci}`}>
            <div className="subhead"><span>{label}</span><span>{cluster.length}</span></div>
            <div className="icon-grid">
              {cluster.map((item, ii) => (
                <span className="icon-cell" key={ii}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`data:image/png;base64,${item.screenshot}`} alt="" />
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ─── Icons for actions ────────────────────────────────────────── */

const LinkIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="M6.5 9.5l3-3M7 4.5l1-1a2.83 2.83 0 014 4l-1 1M9 11.5l-1 1a2.83 2.83 0 01-4-4l1-1" strokeLinecap="round" />
  </svg>
);
const DownloadIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="M8 2.5v8M4.5 7L8 10.5 11.5 7M3 13.5h10" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const ExternalIcon = () => (
  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M6 3.5H3.5v9h9V10M9 3h4v4M13 3L7.5 8.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* ─── Main report ──────────────────────────────────────────────── */

type Entry = LedgerSection & { count: number; unit: string; flush?: boolean; body: ReactNode };

export default function Report({ data, onReset }: { data: ReportData; onReset: () => void }) {
  const { dna } = data;
  const host = hostOf(data.url);
  const bpValues = useMemo(() => breakpointValues(dna.breakpoints ?? []), [dna.breakpoints]);
  const zValues = useMemo(
    () => [...new Set(dna.zIndex ?? [])].filter((z) => !isNaN(Number(z))).sort((a, b) => Number(a) - Number(b)),
    [dna.zIndex],
  );

  /* Toast */
  const [toast, setToast] = useState<{ label: string; value?: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copy = useCallback((value: string, label?: string) => {
    const show = (t: { label: string; value?: string }) => {
      setToast(t);
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 1600);
    };
    if (!navigator.clipboard) { show({ label: "Clipboard isn't available here" }); return; }
    navigator.clipboard.writeText(value).then(
      () => show(label ? { label: `Copied ${label}` } : { label: "Copied", value }),
      () => show({ label: "Couldn't copy to the clipboard" }),
    );
  }, []);

  /* Sections */
  const tokens: Entry[] = TOKEN_SECTIONS.map((s) => {
    switch (s.id) {
      case "colors":
        return { ...s, count: dna.colors.length, unit: plural(dna.colors.length, "color"), body: <Colors colors={dna.colors} /> };
      case "typography":
        return { ...s, count: dna.fonts.length, unit: plural(dna.fonts.length, "family", "families"), body: <Typography fonts={dna.fonts} /> };
      case "spacing":
        return { ...s, count: dna.spacing.length, unit: plural(dna.spacing.length, "value"), body: <Spacing spacing={dna.spacing} /> };
      case "radii":
        return { ...s, count: dna.radii.length, unit: plural(dna.radii.length, "value"), body: <Radii radii={dna.radii} /> };
      case "shadows":
        return { ...s, count: dna.shadows.length, unit: plural(dna.shadows.length, "value"), body: <Shadows shadows={dna.shadows} /> };
      case "gradients": {
        const g = dna.gradients ?? [];
        return { ...s, count: g.length, unit: plural(g.length, "gradient"), body: <Gradients gradients={g} /> };
      }
      case "layout": {
        const n = layoutCount(dna.layout);
        return { ...s, count: n, unit: plural(n, "entry", "entries"), body: dna.layout ? <Layout layout={dna.layout} /> : null };
      }
      case "breakpoints":
        return { ...s, count: bpValues.length, unit: plural(bpValues.length, "breakpoint"), body: <Breakpoints values={bpValues} /> };
      case "zindex":
        return { ...s, count: zValues.length, unit: plural(zValues.length, "value"), body: <ZIndex values={zValues} /> };
      case "css-vars": {
        const v = dna.cssVars ?? [];
        return { ...s, count: v.length, unit: plural(v.length, "variable"), body: <CssVariables cssVars={v} /> };
      }
      default:
        return { ...s, count: 0, unit: "", body: null };
    }
  });

  const known = new Set(COMPONENT_SECTIONS.map((c) => c.type));
  const extraGroups = data.components.filter((g) => !known.has(g.type));
  const components: Entry[] = [
    ...COMPONENT_SECTIONS,
    ...extraGroups.map((g, i) => ({
      code: `B${COMPONENT_SECTIONS.length + i + 1}`,
      type: g.type,
      id: slugId(g.type),
      label: g.type,
      hint: "",
    })),
  ].map((s) => {
    const group = data.components.find((g) => g.type === s.type);
    const found = group ? group.clusters.flat().length : 0;
    const variants = group?.clusters.length ?? 0;
    const unit = s.type === "Icons" ? plural(found, "icon") : `${found} found · ${plural(variants, "variant")}`;
    const body = group ? (s.type === "Icons" ? <Icons group={group} /> : <Components group={group} />) : null;
    return { ...s, count: found, unit, body };
  });

  const totalComponents = components.filter((e) => e.id !== "c-icons").reduce((a, e) => a + e.count, 0);
  const idsKey = ["summary", ...tokens.map((e) => e.id), ...components.map((e) => e.id)].join("|");

  /* Active section tracking */
  const [active, setActive] = useState("summary");
  useEffect(() => {
    const ids = idsKey.split("|");
    const onScroll = () => {
      const y = window.scrollY + 120;
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top + window.scrollY <= y) current = id;
      }
      if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) current = ids[ids.length - 1];
      setActive(current);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, [idsKey]);

  /* J / K move between sections */
  useEffect(() => {
    const ids = idsKey.split("|");
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key !== "j" && key !== "k") return;
      const i = ids.indexOf(active);
      const next = ids[Math.max(0, Math.min(ids.length - 1, i + (key === "j" ? 1 : -1)))];
      document.getElementById(next)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [idsKey, active]);

  const go = (id: string) => (e?: MouseEvent) => {
    e?.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const home = (e: MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); onReset(); };
  const copyLink = () => copy(`${window.location.origin}/report/${data.id}`, "link to this report");
  const downloadPdf = () => window.open(`/api/pdf/${data.id}`, "_blank");

  const desc = dna.meta?.description?.trim();
  const theme = dna.meta?.themeColor?.trim();

  const stats = [
    { n: dna.colors.length, label: "Colors", id: "colors" },
    { n: dna.fonts.length, label: "Type families", id: "typography" },
    { n: dna.spacing.length, label: "Spacing values", id: "spacing" },
    { n: dna.radii.length, label: "Radii", id: "radii" },
    { n: dna.shadows.length, label: "Shadows", id: "shadows" },
    { n: totalComponents, label: "Components", id: components[0]?.id ?? "c-buttons" },
  ];

  const navGroup = (title: string, entries: Entry[]) => (
    <div className="nav-group">
      <div className="nav-group__label">{title}</div>
      {entries.map((e) => (
        <button
          key={e.id}
          type="button"
          className="nav-item"
          aria-current={active === e.id ? "true" : undefined}
          data-nil={e.count === 0 ? "" : undefined}
          onClick={go(e.id)}
        >
          <span>{e.label}</span>
          <span className="badge">{e.count}</span>
        </button>
      ))}
    </div>
  );

  return (
    <CopyContext.Provider value={copy}>
      <div className="report">
        {/* Sidebar (desktop) */}
        <aside className="sidebar no-print" aria-label="Report sections">
          <div className="sidebar__brand"><Wordmark onClick={home} /></div>
          <div className="sidebar__site">
            <div className="sidebar__host" title={data.url}>{host}</div>
            <div className="sidebar__date">Scanned {formatDate(data.scannedAt)}</div>
          </div>
          <nav className="sidebar__nav">
            <div className="nav-group">
              <button
                type="button"
                className="nav-item"
                aria-current={active === "summary" ? "true" : undefined}
                onClick={go("summary")}
              >
                <span>Overview</span>
              </button>
            </div>
            {navGroup("Tokens", tokens)}
            {navGroup("Components", components)}
          </nav>
          <div className="sidebar__foot">
            <button type="button" className="btn btn--secondary btn--sm" onClick={onReset} style={{ justifySelf: "start" }}>New scan</button>
            <span className="sidebar__hint"><span className="kbd">J</span><span className="kbd">K</span>&nbsp;to move between sections</span>
          </div>
        </aside>

        <div className="report-main">
          <header className="topbar no-print">
            <div className="topbar__inner">
              <nav className="crumbs" aria-label="Breadcrumb">
                <Link href="/" onClick={home} className="crumbs__logo" aria-label="Component Census, home"><LogoMark /></Link>
                <Link href="/" onClick={home} className="crumbs__home">Component Census</Link>
                <span aria-hidden="true">/</span>
                <strong>{host}</strong>
              </nav>
              <div className="topbar__actions">
                <button type="button" className="btn btn--ghost btn--sm" onClick={copyLink}>
                  <LinkIcon /> <span className="label-long">Copy link</span>
                </button>
                <button type="button" className="btn btn--secondary btn--sm" onClick={downloadPdf}>
                  <DownloadIcon /> <span className="label-long">Download</span> PDF
                </button>
              </div>
            </div>
          </header>

          <div className="report-body">
            {/* Overview */}
            <section id="summary" className="summary sec" aria-label="Overview">
              <div className="panel">
                <div className="summary__head">
                  <h1 className="summary__title">{data.pageTitle || host}</h1>
                  <a className="summary__url" href={data.url} target="_blank" rel="noopener noreferrer">
                    {data.url} <ExternalIcon />
                  </a>
                  {desc && <p className="summary__desc">{desc}</p>}
                </div>
                <div className="meta">
                  <span><b>Scanned</b> {formatDate(data.scannedAt)}, {formatTime(data.scannedAt)}</span>
                  <span>
                    <b>Theme color</b>
                    {theme ? (<><span className="dot" style={{ background: theme }} /><span className="mono">{theme}</span></>) : "Not set"}
                  </span>
                  <span><b>Report ID</b> <span className="mono">{data.id.slice(0, 8)}</span></span>
                </div>
              </div>

              <div className="stats">
                {stats.map((s) => (
                  <a key={s.label} href={`#${s.id}`} className="panel stat" onClick={go(s.id)} data-nil={s.n === 0 ? "" : undefined}>
                    <span className="stat__label">{s.label}</span>
                    <span className="stat__n">{s.n}</span>
                  </a>
                ))}
              </div>
            </section>

            <div className="group-head">
              <h2>Tokens</h2>
              <p>{tokens.filter((t) => t.count > 0).length} of {tokens.length} categories found · click any value to copy</p>
            </div>
            {tokens.map((e, i) => (
              <Section key={e.id} num={i + 1} section={e} count={e.count} unit={e.unit} flush={e.flush}>{e.body}</Section>
            ))}

            <div className="group-head">
              <h2>Components</h2>
              <p>One example per variant · count shows similar elements on the page</p>
            </div>
            {components.map((e, i) => (
              <Section key={e.id} num={tokens.length + i + 1} section={e} count={e.count} unit={e.unit}>{e.body}</Section>
            ))}

            <footer className="report-foot">
              <span>Generated by Component Census</span>
              <span>{data.url}</span>
            </footer>
          </div>
        </div>

        <div className="toast no-print" role="status" aria-live="polite" data-show={toast ? "" : undefined}>
          {toast?.label}
          {toast?.value && <code>{toast.value}</code>}
        </div>
      </div>
    </CopyContext.Provider>
  );
}
