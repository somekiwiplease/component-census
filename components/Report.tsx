"use client";

import { useState, useEffect, type CSSProperties } from "react";
import type {
  ReportData,
  ComponentGroup,
  ComponentItem,
  ColorToken,
  CssVarEntry,
  GradientToken,
  LayoutData,
} from "@/lib/types";

/* ─── Helpers ──────────────────────────────────────────────────── */

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric",
  });
}

function countComponents(groups: ComponentGroup[]) {
  return groups.reduce((acc, g) => acc + g.clusters.flat().length, 0);
}

const CATEGORY_LABELS: Record<string, string> = {
  color: "Colors",
  colours: "Colors",
  fg: "Foreground",
  bg: "Background",
  background: "Background",
  text: "Typography",
  font: "Typography",
  type: "Typography",
  size: "Sizing",
  space: "Spacing",
  spacing: "Spacing",
  spacer: "Spacing",
  gap: "Spacing",
  radius: "Radius",
  rounded: "Radius",
  shadow: "Shadows",
  elevation: "Shadows",
  border: "Borders",
  stroke: "Borders",
  motion: "Motion",
  duration: "Motion",
  transition: "Motion",
  ease: "Motion",
  z: "Z-Index",
  layer: "Z-Index",
  breakpoint: "Breakpoints",
  screen: "Breakpoints",
  blade: "Layout",
  grid: "Layout",
};

const CSS_VAR_GROUP_ORDER = [
  "Colors",
  "Background",
  "Foreground",
  "Typography",
  "Spacing",
  "Radius",
  "Shadows",
  "Borders",
  "Motion",
  "Z-Index",
  "Layout",
  "Breakpoints",
] as const;

function cssVarCategorySegment(name: string): string {
  const n = name.trim();
  if (!n.startsWith("--")) return "other";
  const rest = n.slice(2);
  const dash = rest.indexOf("-");
  const seg = (dash === -1 ? rest : rest.slice(0, dash)).toLowerCase();
  return seg || "other";
}

const THIRD_PARTY_PREFIXES = [
  "--osano-",
  "--cookieconsent-",
  "--onetrust-",
  "--intercom-",
  "--hubspot-",
  "--drift-",
  "--zendesk-",
  "--gtm-",
];

const isThirdParty = (name: string) =>
  THIRD_PARTY_PREFIXES.some((p) => name.startsWith(p));

function groupCssVarsForRender(entries: CssVarEntry[]): {
  label: string;
  rows: CssVarEntry[];
  note?: string;
}[] {
  const firstParty = entries.filter((e) => !isThirdParty(e.name));
  const thirdParty = entries.filter((e) => isThirdParty(e.name));

  const mergeKeyToRows = new Map<string, CssVarEntry[]>();
  for (const e of firstParty) {
    const seg = cssVarCategorySegment(e.name);
    const friendly =
      CATEGORY_LABELS[seg] ?? seg.charAt(0).toUpperCase() + seg.slice(1);
    if (!mergeKeyToRows.has(friendly)) mergeKeyToRows.set(friendly, []);
    mergeKeyToRows.get(friendly)!.push(e);
  }
  const labels = [...mergeKeyToRows.keys()];
  const ordered: string[] = [];
  for (const g of CSS_VAR_GROUP_ORDER) {
    if (labels.includes(g)) ordered.push(g);
  }
  const unknown = labels
    .filter((l) => !CSS_VAR_GROUP_ORDER.includes(l as (typeof CSS_VAR_GROUP_ORDER)[number]))
    .sort((a, b) => a.localeCompare(b));
  ordered.push(...unknown);
  const groups: {
    label: string;
    rows: CssVarEntry[];
    note?: string;
  }[] = ordered.map((label) => ({
    label,
    rows: (mergeKeyToRows.get(label) ?? [])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));

  if (thirdParty.length > 0) {
    groups.push({
      label: "Third Party",
      rows: thirdParty
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name)),
      note: "Variables from third-party scripts (analytics, consent tools, etc.)",
    });
  }

  return groups;
}

function valueLooksLikeColor(value: string): boolean {
  const v = value.trim();
  return /^(#[0-9a-fA-F]{3,8}|rgb\(|rgba\()/i.test(v);
}

function valueIsVarReference(value: string): boolean {
  return value.trim().startsWith("var(");
}

function getLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** For gradient chips: treat non-hex as dark so borders stay readable */
function gradientSwatchIsLight(cssColor: string): boolean {
  const m = cssColor.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (!m) return false;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  if (h.length === 8) h = h.slice(0, 6);
  if (h.length !== 6) return false;
  return getLuminance(`#${h}`) > 0.5;
}

/* ─── Shared tokens ────────────────────────────────────────────── */
const T = {
  // typography
  mono: "'Geist Mono', 'Fira Mono', ui-monospace, monospace",
  sans: "'Geist', 'Inter', system-ui, sans-serif",
  display: "'Inter Tight', 'Inter', system-ui, sans-serif",

  // colors
  ink: "#0D0D0D",
  inkLight: "#6B6B6B",
  inkFaint: "#ABABAB",
  rule: "#E8E8E8",
  ruleFaint: "#F3F3F3",
  bg: "#FFFFFF",
  bgOff: "#FAFAFA",
  accent: "#FF4D00",

  // spacing
  sectionGap: 80,
  colGap: 40,
};

const SECTIONS = [
  { id: "cover", label: "Overview" },
  { id: "tokens", label: "Tokens" },
  { id: "colors", label: "Colors" },
  { id: "gradients", label: "Gradients" },
  { id: "typography", label: "Typography" },
  { id: "css-vars", label: "CSS Variables" },
  { id: "spacing", label: "Spacing" },
  { id: "layout", label: "Layout" },
  { id: "zindex", label: "Z-Index" },
  { id: "breakpoints", label: "Breakpoints" },
  { id: "radii", label: "Radii" },
  { id: "shadows", label: "Shadows" },
  { id: "components", label: "Components" },
] as const;

const BREAKPOINT_GROUPS = [
  { label: "Mobile", max: 767, dot: "#FF6B6B" },
  { label: "Tablet", max: 1023, dot: "#FFB347" },
  { label: "Desktop", max: 1439, dot: "#4ECDC4" },
  { label: "Wide", max: Infinity, dot: "#45B7D1" },
] as const;

function assignBreakpointGroup(px: number): number {
  for (let i = 0; i < BREAKPOINT_GROUPS.length; i++) {
    if (px <= BREAKPOINT_GROUPS[i].max) return i;
  }
  return BREAKPOINT_GROUPS.length - 1;
}

/* ─── Section heading ──────────────────────────────────────────── */
function SectionHeading({ label, meta }: { label: string; meta?: string }) {
  return (
    <div className="section-heading" style={{
      display: "flex",
      alignItems: "baseline",
      justifyContent: "space-between",
      borderBottom: `1.5px solid ${T.ink}`,
      paddingBottom: 10,
      marginBottom: 32,
    }}>
      <span style={{
        fontFamily: T.display,
        fontWeight: 600,
        fontSize: 13,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        color: T.ink,
      }}>
        {label}
      </span>
      {meta && (
        <span style={{
          fontFamily: T.mono,
          fontSize: 12,
          color: T.inkFaint,
          letterSpacing: "0.04em",
        }}>
          {meta}
        </span>
      )}
    </div>
  );
}

/* ─── DNA: Color palette ───────────────────────────────────────── */
function getColorCategory(hex: string, usages: string[]): string {
  // Convert hex to HSL to detect saturation and lightness
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const s = max === min ? 0 : l > 0.5
    ? (max - min) / (2 - max - min)
    : (max - min) / (max + min);

  // Borders first — only used as border
  if (usages.length === 1 && usages[0] === "border") return "Borders";
  if (usages.every((u) => u === "border" || u === "outline")) return "Borders";

  // Backgrounds — very light or explicitly background
  if (usages.includes("background") && l > 0.85) return "Backgrounds";
  if (l > 0.92) return "Backgrounds";

  // Text — very dark or explicitly text
  if (usages.includes("text") && l < 0.15) return "Text";
  if (l < 0.08) return "Text";

  // Neutrals — low saturation (greys)
  if (s < 0.12) return "Neutrals";

  // Brand — high saturation, mid luminance
  if (s > 0.25 && l > 0.1 && l < 0.9) return "Brand";

  // Fallback based on dominant usage
  if (usages.includes("background")) return "Backgrounds";
  if (usages.includes("text")) return "Text";

  return "Other";
}

const CATEGORY_ORDER = ["Brand", "Neutrals", "Backgrounds", "Text", "Borders", "Other"];

const CATEGORY_COLORS: Record<string, string> = {
  Brand: "#FF4D00",
  Neutrals: "#888888",
  Backgrounds: "#4ECDC4",
  Text: "#1a1a1a",
  Borders: "#AAAAAA",
  Other: "#CCCCCC",
};

function ColorPalette({ colors }: { colors: ColorToken[] }) {
  if (colors.length === 0) return null;

  // Group colors by category
  const grouped = new Map<string, ColorToken[]>();
  for (const order of CATEGORY_ORDER) grouped.set(order, []);

  for (const color of colors) {
    const cat = getColorCategory(color.hex, color.usages);
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat)!.push(color);
  }

  // Only show categories that have colors
  const activeGroups = CATEGORY_ORDER.filter(
    (cat) => (grouped.get(cat) ?? []).length > 0
  );

  return (
    <div className="dna-section" style={{ marginBottom: T.sectionGap }} id="colors">
      <SectionHeading label="Color Palette" meta={`${colors.length} values`} />

      <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
        {activeGroups.map((cat) => {
          const catColors = grouped.get(cat) ?? [];
          return (
            <div key={cat}>
              {/* Category label */}
              <div style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 16,
              }}>
                <div style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: CATEGORY_COLORS[cat],
                  flexShrink: 0,
                }} />
                <span style={{
                  fontFamily: T.mono,
                  fontSize: 11,
                  color: T.inkFaint,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                }}>
                  {cat} · {catColors.length}
                </span>
              </div>

              {/* Swatches */}
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(80px, 1fr))",
                gap: 12,
              }}>
                {catColors.map((c) => {
                  const light = getLuminance(c.hex) > 0.5;
                  return (
                    <div key={c.hex} style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}>
                      <div style={{
                        height: 56,
                        borderRadius: 6,
                        background: c.hex,
                        border: light ? `1px solid ${T.rule}` : "none",
                        display: "flex",
                        alignItems: "flex-end",
                        padding: "6px 8px",
                      }}>
                        <span style={{
                          fontFamily: T.mono,
                          fontSize: 9,
                          color: light
                            ? "rgba(0,0,0,0.4)"
                            : "rgba(255,255,255,0.6)",
                          letterSpacing: "0.04em",
                        }}>
                          {c.hex}
                        </span>
                      </div>
                      <div style={{
                        fontFamily: T.sans,
                        fontSize: 11,
                        color: T.inkFaint,
                        lineHeight: 1.3,
                      }}>
                        {c.usages.slice(0, 2).join(", ")}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── DNA: Typography ──────────────────────────────────────────── */
function Typography({ fonts }: { fonts: ReportData["dna"]["fonts"] }) {
  if (fonts.length === 0) return null;

  type Scale = ReportData["dna"]["fonts"][number]["scale"];

  const sortScaleDesc = (scale: Scale) =>
    [...scale].sort((a, b) => (parseFloat(b.size) || 0) - (parseFloat(a.size) || 0));

  const tableHeaderCell: CSSProperties = {
    fontFamily: T.mono,
    fontSize: 11,
    color: T.inkFaint,
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    borderBottom: `1px solid ${T.ruleFaint}`,
    paddingBottom: 6,
    marginBottom: 4,
  };

  return (
    <div style={{ marginBottom: T.sectionGap }}>
      <SectionHeading label="Typography" meta={`${fonts.length} ${fonts.length === 1 ? "family" : "families"}`} />
      <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
        {fonts.map((f, fi) => {
          const scale = f.scale ?? [];
          const sortedScale = sortScaleDesc(scale);
          const specimens = sortedScale.slice(0, 8);

          return (
            <div
              key={f.family}
              style={{
                padding: "24px 0",
                borderBottom: fi < fonts.length - 1 ? `1px solid ${T.ruleFaint}` : "none",
                display: "flex",
                flexDirection: "column",
                gap: 0,
              }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "200px 1fr",
                  gap: 32,
                  alignItems: "start",
                }}
              >
                <div>
                  <div style={{ fontFamily: T.display, fontWeight: 600, fontSize: 16, color: T.ink, marginBottom: 4 }}>
                    {f.family}
                  </div>
                  <div style={{ fontFamily: T.mono, fontSize: 13, color: T.inkFaint, letterSpacing: "0.04em" }}>
                    {f.weights.join(" · ")}
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "12px 28px" }}>
                    {specimens.map((row) => {
                      const sizeNum = parseFloat(row.size);
                      const n = !isNaN(sizeNum) && sizeNum > 0 ? sizeNum : 16;
                      return (
                        <div
                          key={row.size}
                          style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}
                        >
                          <div style={{
                            fontFamily: `'${f.family}', sans-serif`,
                            fontSize: Math.max(Math.min(n, 56), 16),
                            color: T.ink,
                            lineHeight: 1,
                          }}>
                            Ag
                          </div>
                          <div style={{ fontFamily: T.mono, fontSize: 13, color: T.inkFaint, letterSpacing: "0.04em" }}>
                            {row.size}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {scale.length > 0 && (
                    <div style={{ marginTop: 20 }}>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "60px 100px minmax(0, 1fr)",
                          columnGap: 16,
                          alignItems: "end",
                        }}
                      >
                        <div style={tableHeaderCell}>Size</div>
                        <div style={tableHeaderCell}>Line height</div>
                        <div style={tableHeaderCell}>Letter spacing</div>
                      </div>
                      {sortedScale.map((row, ri) => (
                        <div
                          key={`${row.size}-${ri}`}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "60px 100px minmax(0, 1fr)",
                            columnGap: 16,
                            alignItems: "center",
                            padding: "5px 0",
                            borderBottom: `1px solid ${T.ruleFaint}`,
                            background: ri % 2 === 0 ? T.bg : T.bgOff,
                          }}
                        >
                          <div style={{ fontFamily: T.mono, fontSize: 14, color: T.ink, width: 60 }}>
                            {row.size}
                          </div>
                          <div style={{ fontFamily: T.mono, fontSize: 14, color: T.inkLight, width: 100 }}>
                            {row.lineHeight ?? "—"}
                          </div>
                          <div style={{ fontFamily: T.mono, fontSize: 14, color: T.inkLight }}>
                            {row.letterSpacing ?? "—"}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── DNA: Gradients ───────────────────────────────────────────── */
function Gradients({ gradients }: { gradients: GradientToken[] }) {
  if (gradients.length === 0) return null;

  const typeLabel = (t: GradientToken["type"]) =>
    t === "radial" ? "RADIAL" : t === "conic" ? "CONIC" : "LINEAR";

  return (
    <div className="dna-section" style={{ marginBottom: T.sectionGap }}>
      <SectionHeading label="Gradients" meta={`${gradients.length}`} />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
          gap: 12,
        }}
      >
        {gradients.map((g, i) => (
          <div key={`${g.value.slice(0, 80)}-${i}`} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                width: "100%",
                height: 80,
                borderRadius: 8,
                backgroundImage: g.value,
                border: `1px solid ${T.rule}`,
              }}
            />
            <span
              style={{
                fontFamily: T.mono,
                fontSize: 11,
                color: T.inkFaint,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
              }}
            >
              {typeLabel(g.type)}
            </span>
            <div style={{ display: "flex", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
              {(g.colors ?? []).map((color, j) => {
                const isLight = gradientSwatchIsLight(color);
                return (
                  <div
                    key={`${color}-${j}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      background: T.bgOff,
                      border: `1px solid ${T.rule}`,
                      borderRadius: 100,
                      padding: "2px 8px 2px 4px",
                    }}
                  >
                    <div
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: color,
                        border: `1px solid ${isLight ? "rgba(13,13,13,0.18)" : T.rule}`,
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontFamily: T.mono,
                        fontSize: 10,
                        color: T.inkLight,
                        letterSpacing: "0.03em",
                      }}
                    >
                      {color.length > 20 ? `${color.slice(0, 20)}…` : color}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── DNA: CSS variables ───────────────────────────────────────── */
function CssVariables({ cssVars }: { cssVars?: CssVarEntry[] }) {
  if (!cssVars || cssVars.length === 0) return null;
  const grouped = groupCssVarsForRender(cssVars);

  return (
    <div className="dna-section" style={{ marginBottom: T.sectionGap }}>
      <SectionHeading label="CSS Variables" meta={`${cssVars.length}`} />
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        {grouped.map(({ label, rows, note }) =>
          rows.length === 0 ? null : (
            <div key={label}>
              <div style={{
                fontFamily: T.mono,
                fontSize: 12,
                fontWeight: 600,
                color: T.inkLight,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                marginBottom: note ? 0 : 12,
              }}>
                {label}
              </div>
              {note ? (
                <div style={{
                  fontFamily: T.mono,
                  fontSize: 11,
                  color: T.inkFaint,
                  marginBottom: 12,
                }}>
                  {note}
                </div>
              ) : null}
              <div style={{ display: "flex", flexDirection: "column" }}>
                {rows.map((row) => (
                  <div
                    key={row.name}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
                      gap: 16,
                      alignItems: "center",
                      padding: "10px 0",
                      borderBottom: `1px solid ${T.ruleFaint}`,
                    }}
                  >
                    <span style={{
                      fontFamily: T.mono,
                      fontSize: 13,
                      color: T.ink,
                      wordBreak: "break-all",
                      letterSpacing: "0.02em",
                    }}>
                      {row.name}
                    </span>
                    <span style={{
                      fontFamily: T.mono,
                      fontSize: 13,
                      color: valueIsVarReference(row.value) ? T.inkFaint : T.inkLight,
                      wordBreak: "break-all",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      letterSpacing: "0.02em",
                    }}>
                      {valueLooksLikeColor(row.value) && !valueIsVarReference(row.value) && (
                        <span
                          title={row.value}
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 2,
                            flexShrink: 0,
                            background: row.value,
                            border: `1px solid ${T.rule}`,
                          }}
                        />
                      )}
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}

/* ─── DNA: Spacing scale ───────────────────────────────────────── */
function SpacingScale({ spacing }: { spacing: ReportData["dna"]["spacing"] }) {
  if (spacing.length === 0) return null;
  const maxCount = Math.max(...spacing.map((s) => s.count));
  const finiteVals = spacing
    .map((s) => parseFloat(s.value))
    .filter((n) => Number.isFinite(n) && n > 0);
  const maxVal = finiteVals.length > 0 ? Math.max(...finiteVals) : 1;

  return (
    <div className="dna-section" style={{ marginBottom: T.sectionGap }}>
      <SectionHeading label="Spacing Scale" meta={`${spacing.length} values`} />

      <div style={{
        display: "flex",
        alignItems: "flex-end",
        gap: 8,
        height: 120,
        borderBottom: `1px solid ${T.rule}`,
        paddingBottom: 0,
        marginBottom: 12,
      }}>
        {spacing.map((s) => {
          const num = parseFloat(s.value);
          const barH = Math.max(4, Math.round((s.count / maxCount) * 100));
          const barW = Math.max(16, Math.min(Math.round((num / maxVal) * 40), 48));
          const opacity = 0.3 + (s.count / maxCount) * 0.7;
          return (
            <div
              key={s.value}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: 4,
                height: "100%",
              }}
            >
              <span style={{
                fontFamily: T.mono,
                fontSize: 11,
                color: T.inkFaint,
                writingMode: "vertical-rl",
                textOrientation: "mixed",
                transform: "rotate(180deg)",
                marginBottom: 4,
              }}>
                ×{s.count}
              </span>
              <div style={{
                width: barW,
                height: barH,
                background: T.accent,
                opacity,
                borderRadius: "3px 3px 0 0",
                flexShrink: 0,
              }} />
            </div>
          );
        })}
      </div>

      <div style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
      }}>
        {spacing.map((s) => {
          const num = parseFloat(s.value);
          const barW = Math.max(16, Math.min(Math.round((num / maxVal) * 40), 48));
          return (
            <div
              key={`${s.value}-label`}
              style={{
                width: barW,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 2,
                flexShrink: 0,
              }}
            >
              <span style={{
                fontFamily: T.mono,
                fontSize: 11,
                color: T.inkLight,
                textAlign: "center",
                wordBreak: "break-all",
                lineHeight: 1.2,
              }}>
                {s.value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── DNA: Breakpoints ─────────────────────────────────────────── */
function Breakpoints({ breakpoints }: { breakpoints: string[] }) {
  if (!breakpoints || breakpoints.length === 0) return null;

  const values = breakpoints
    .map((b) => parseInt(String(b).replace(/px/gi, "").trim(), 10))
    .filter((n) => !isNaN(n))
    .sort((a, b) => a - b);

  if (values.length === 0) return null;

  return (
    <div className="dna-section" style={{ marginBottom: T.sectionGap }}>
      <SectionHeading label="Breakpoints" meta={`${breakpoints.length} values`} />

      {(() => {
        const buckets = BREAKPOINT_GROUPS.map(() => ({ count: 0, uniq: new Set<number>() }));
        for (const v of values) {
          const g = assignBreakpointGroup(v);
          buckets[g].count++;
          buckets[g].uniq.add(v);
        }

        return (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: 12,
            }}
          >
            {BREAKPOINT_GROUPS.map((grp, gi) => {
              const { count, uniq } = buckets[gi]!;
              const list = Array.from(uniq).sort((a, b) => a - b);
              const empty = list.length === 0;

              return (
                <div
                  key={grp.label}
                  style={{
                    border: `1px solid ${T.rule}`,
                    borderRadius: 8,
                    padding: "16px 20px",
                    background: T.bg,
                    opacity: empty ? 0.4 : 1,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 12,
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          background: grp.dot,
                          display: "inline-block",
                          marginRight: 8,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontFamily: T.sans,
                          fontSize: 13,
                          fontWeight: 600,
                          color: T.ink,
                        }}
                      >
                        {grp.label}
                      </span>
                    </div>
                    <span
                      style={{
                        fontFamily: T.mono,
                        fontSize: 11,
                        color: T.inkFaint,
                        flexShrink: 0,
                      }}
                    >
                      {count} {count === 1 ? "value" : "values"}
                    </span>
                  </div>

                  {!empty ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {list.map((val) => (
                        <div
                          key={`${grp.label}-${val}`}
                          style={{
                            background: T.bgOff,
                            border: `1px solid ${T.rule}`,
                            borderRadius: 100,
                            padding: "3px 10px",
                            fontFamily: T.mono,
                            fontSize: 12,
                            color: T.inkLight,
                          }}
                        >
                          {val}px
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      style={{
                        fontFamily: T.mono,
                        fontSize: 12,
                        color: T.inkFaint,
                      }}
                    >
                      —
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}
    </div>
  );
}

/* ─── DNA: Z-Index ─────────────────────────────────────────────── */
function ZIndex({ zIndex }: { zIndex: string[] }) {
  if (zIndex.length === 0) return null;

  const sorted = [...zIndex]
    .map((z) => ({ raw: z, n: Number(z) }))
    .filter((x) => !isNaN(x.n))
    .sort((a, b) => a.n - b.n)
    .map((x) => x.raw);

  const stackColors = ["#1a1a1a", "#3a3a3a", "#6a6a6a", "#a0a0a0"] as const;

  return (
    <div className="dna-section" style={{ marginBottom: T.sectionGap }}>
      <SectionHeading label="Z-Index Scale" meta={`${sorted.length}`} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 28 }}>
        {sorted.map((z) => (
          <span
            key={z}
            style={{
              background: T.bgOff,
              border: `1px solid ${T.rule}`,
              borderRadius: 100,
              padding: "4px 16px",
              fontFamily: T.mono,
              fontSize: 15,
              color: T.ink,
              fontWeight: 600,
            }}
          >
            {z}
          </span>
        ))}
      </div>
      <div
        style={{
          position: "relative",
          width: 160,
          height: 100,
          marginTop: 16,
          marginBottom: 8,
        }}
      >
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: i * 12,
              top: i * 8,
              width: 60,
              height: 60,
              borderRadius: 8,
              background: stackColors[i],
              border: "1px solid rgba(255,255,255,0.1)",
            }}
          />
        ))}
      </div>
    </div>
  );
}

/* ─── DNA: Layout (grid / flex / containers) ───────────────────── */
function LayoutSection({ layout }: { layout: LayoutData | undefined }) {
  if (!layout) return null;
  const { containers, tokens, usesGrid, usesFlex } = layout;
  const hasContainers = containers.length > 0;
  const hasTokens = tokens.length > 0;
  if (!hasContainers && !hasTokens) return null;

  const patternRows = tokens.filter((t) => t.count > 1);

  const pillBase = {
    borderRadius: 100,
    padding: "4px 14px" as const,
    fontSize: 14,
    fontFamily: T.sans,
    fontWeight: 500 as const,
  };

  return (
    <div className="dna-section" style={{ marginBottom: T.sectionGap }}>
      <SectionHeading
        label="Layout"
        meta={
          [hasContainers ? `${containers.length} widths` : null, patternRows.length > 0 ? `${patternRows.length} patterns` : null]
            .filter(Boolean)
            .join(" · ") || undefined
        }
      />

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 28 }}>
        <span
          style={{
            ...pillBase,
            background: usesGrid ? T.accent : T.bgOff,
            color: usesGrid ? "#fff" : T.inkFaint,
            border: usesGrid ? "none" : `1px solid ${T.rule}`,
          }}
        >
          CSS Grid
        </span>
        <span
          style={{
            ...pillBase,
            background: usesFlex ? T.accent : T.bgOff,
            color: usesFlex ? "#fff" : T.inkFaint,
            border: usesFlex ? "none" : `1px solid ${T.rule}`,
          }}
        >
          Flexbox
        </span>
      </div>

      {hasContainers && (
        <div style={{ marginBottom: patternRows.length > 0 ? 28 : 0 }}>
          <div style={{
            fontFamily: T.mono,
            fontSize: 12,
            fontWeight: 600,
            color: T.inkLight,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: 12,
          }}>
            Max-width Containers
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {containers.map((c) => (
              <div
                key={c.value}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  background: T.bgOff,
                  border: `1px solid ${T.rule}`,
                  borderRadius: 100,
                  padding: "4px 10px 4px 10px",
                }}
              >
                <span style={{ fontFamily: T.mono, fontSize: 13, color: T.inkLight, letterSpacing: "0.04em" }}>
                  {c.value}
                </span>
                <span style={{ fontFamily: T.mono, fontSize: 12, color: T.inkFaint }}>×{c.count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {patternRows.length > 0 && (
        <div>
          <div style={{
            fontFamily: T.mono,
            fontSize: 12,
            fontWeight: 600,
            color: T.inkLight,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: 12,
          }}>
            Layout Patterns
          </div>
          <div style={{
            border: `1px solid ${T.rule}`,
            borderRadius: 8,
            overflow: "hidden",
          }}>
            {patternRows.map((row, i) => (
              <div
                key={`${row.type}-${row.selector}-${row.gap}-${i}`}
                style={{
                  display: "grid",
                  gridTemplateColumns: "72px minmax(0, 1.2fr) 88px minmax(0, 1fr) 52px",
                  gap: 12,
                  alignItems: "center",
                  padding: "10px 14px",
                  background: i % 2 === 0 ? T.bg : "#FAFAFA",
                  borderBottom: i < patternRows.length - 1 ? `1px solid ${T.ruleFaint}` : "none",
                  fontSize: 14,
                }}
              >
                <span
                  style={{
                    fontFamily: T.mono,
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    background: row.type === "grid" ? "#E8F0FF" : "#F0F0F0",
                    borderRadius: 4,
                    padding: "2px 6px",
                    justifySelf: "start",
                    color: T.ink,
                  }}
                >
                  {row.type === "grid" ? "GRID" : row.type === "flex" ? "FLEX" : "BLOCK"}
                </span>
                <span style={{
                  fontFamily: T.sans,
                  color: T.ink,
                  wordBreak: "break-all",
                  lineHeight: 1.35,
                }}>
                  {row.selector}
                </span>
                <span style={{ fontFamily: T.mono, fontSize: 13, color: T.inkLight }}>
                  {row.type === "grid" && row.columns != null ? `${row.columns} col` : "—"}
                </span>
                <span style={{ fontFamily: T.mono, fontSize: 13, color: T.inkLight, wordBreak: "break-all" }}>
                  {row.gap?.trim() || "—"}
                </span>
                <span style={{ fontFamily: T.mono, fontSize: 13, color: T.inkFaint, justifySelf: "end" }}>
                  ×{row.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── DNA: Border radii ────────────────────────────────────────── */
function Radii({ radii }: { radii: ReportData["dna"]["radii"] }) {
  if (radii.length === 0) return null;
  return (
    <div style={{ marginBottom: T.sectionGap }}>
      <SectionHeading label="Border Radii" meta={`${radii.length} values`} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
        {radii.map((r) => (
          <div key={r.value} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            <div style={{ width: 56, height: 56, background: T.ink, borderRadius: r.value }} />
            <span style={{ fontFamily: T.mono, fontSize: 13, color: T.inkLight, letterSpacing: "0.04em" }}>
              {r.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── DNA: Shadows ─────────────────────────────────────────────── */
function Shadows({ shadows }: { shadows: ReportData["dna"]["shadows"] }) {
  if (shadows.length === 0) return null;
  return (
    <div style={{ marginBottom: T.sectionGap }}>
      <SectionHeading label="Shadows" meta={`${shadows.length} values`} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
        {shadows.map((sh, i) => (
          <div key={i} style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
          }}>
            <div style={{
              width: 72,
              height: 72,
              background: T.bg,
              borderRadius: 10,
              boxShadow: sh.value,
              border: `1px solid ${T.ruleFaint}`,
            }} />
            <div style={{
              fontFamily: T.mono,
              fontSize: 11,
              color: T.inkFaint,
              maxWidth: 100,
              wordBreak: "break-all",
              textAlign: "center",
              lineHeight: 1.5,
            }}>
              {sh.value.length > 48 ? sh.value.slice(0, 48) + "…" : sh.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Icon inventory (inline SVGs by size bucket) ──────────────── */
function IconInventory({ group }: { group: ComponentGroup }) {
  const total = group.clusters.flat().length;
  return (
    <div className="icon-inventory dna-section" style={{ marginBottom: T.sectionGap }}>
      <SectionHeading label="Icon Inventory" meta={`${total}`} />
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        {group.clusters.map((cluster, ci) => {
          const label = cluster[0]?.styles.iconSizeBucket ?? `${ci}px`;
          return (
            <div key={`${label}-${ci}`}>
              <div style={{
                fontFamily: T.mono,
                fontSize: 13,
                color: T.inkLight,
                letterSpacing: "0.04em",
                marginBottom: 10,
              }}>
                {label}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {cluster.map((item, ii) => (
                  <div
                    key={ii}
                    style={{
                      width: 40,
                      height: 40,
                      background: "#F5F5F5",
                      borderRadius: 6,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                    }}
                  >
                    <img
                      src={`data:image/png;base64,${item.screenshot}`}
                      alt=""
                      style={{ maxWidth: 36, maxHeight: 36, objectFit: "contain", display: "block" }}
                    />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── Component thumbnail ──────────────────────────────────────── */
function ComponentThumb({ item }: { item: ComponentItem }) {
  return (
    <div className="component-thumb" style={{
      border: `1px solid ${T.rule}`,
      borderRadius: 8,
      overflow: "hidden",
      background: T.bg,
      display: "inline-flex",
      flexDirection: "column",
      minWidth: 0,
    }}>
      <div style={{
        padding: "16px 20px",
        background: T.bgOff,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 64,
        borderBottom: `1px solid ${T.rule}`,
      }}>
        <img
          src={`data:image/png;base64,${item.screenshot}`}
          alt={item.text || item.tag}
          style={{ maxWidth: "100%", maxHeight: 180, objectFit: "contain", display: "block" }}
        />
      </div>
      <div style={{ padding: "8px 12px", background: T.bg }}>
        <div style={{ fontFamily: T.mono, fontSize: 13, color: T.inkFaint, letterSpacing: "0.04em" }}>
          {"<" + item.tag + ">"}
        </div>
        {item.text && (
          <div style={{
            fontFamily: T.sans,
            fontSize: 14,
            color: T.inkLight,
            marginTop: 2,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            maxWidth: 180,
          }}>
            {item.text}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Component group ──────────────────────────────────────────── */
function ComponentSection({ group }: { group: ComponentGroup }) {
  // One representative per cluster — the first item
  const representatives = group.clusters.map((cluster) => cluster[0]).filter(Boolean);
  const totalFound = group.clusters.flat().length;
  return (
    <div className="component-group" style={{ marginBottom: 56 }}>
      <SectionHeading
        label={group.type}
        meta={`${totalFound} found · ${group.clusters.length} ${group.clusters.length === 1 ? "variant" : "variants"}`}
      />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {representatives.map((item, ii) => (
          <ComponentThumb key={ii} item={item} />
        ))}
      </div>
    </div>
  );
}

/* ─── Main Report ──────────────────────────────────────────────── */
export default function Report({
  data,
  onReset,
}: {
  data: ReportData;
  onReset: () => void;
}) {
  const cssVars = data.dna.cssVars ?? [];
  const iconsGroup = data.components.find((g) => g.type === "Icons");
  const componentSections = data.components.filter((g) => g.type !== "Icons");
  const totalComponents = countComponents(data.components);
  const reportUrl = typeof window !== "undefined"
    ? `${window.location.origin}/report/${data.id}`
    : "";

  const [activeSection, setActiveSection] = useState<string>("cover");
  const activeSections = new Set([
    "cover", "tokens", "colors",
    ...(data.dna.gradients?.length > 0 ? ["gradients"] : []),
    "typography",
    ...(data.dna.cssVars?.length > 0 ? ["css-vars"] : []),
    "spacing",
    "layout",
    ...(data.dna.zIndex?.length > 0 ? ["zindex"] : []),
    ...(data.dna.breakpoints?.length > 0 ? ["breakpoints"] : []),
    "radii",
    "shadows",
    "components",
  ]);
  const visibleSections = SECTIONS.filter((s) => activeSections.has(s.id));

  function copyLink() {
    navigator.clipboard.writeText(reportUrl);
  }

  function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  }

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY + 140;

      let currentSection: (typeof SECTIONS)[number]["id"] = visibleSections[0]!.id;

      for (const { id } of visibleSections) {
        const el = document.getElementById(id);
        if (!el) continue;
        const elTop = el.offsetTop;
        if (scrollY >= elTop) {
          currentSection = id;
        }
      }
      setActiveSection(currentSection);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Inter+Tight:wght@500;600;700;800&family=Syne:wght@700;800&display=swap');
        @import url('https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600&display=swap');
        @import url('https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&display=swap');

        * { box-sizing: border-box; }

        .report-page {
          background: #fff;
          color: #0D0D0D;
          -webkit-font-smoothing: antialiased;
          font-size: 16px;
          line-height: 1.6;
        }

        .sidebar {
          position: fixed;
          left: 0;
          top: 0;
          height: 100vh;
          width: 200px;
          z-index: 50;
        }

        .sidebar-item {
          outline: none !important;
          background: transparent;
          border: none;
          cursor: pointer;
        }
        .sidebar-item:focus {
          outline: none !important;
          box-shadow: none !important;
        }
        .sidebar-item:hover {
          background: #F3F3F3;
        }

        @media (max-width: 1200px) {
          .sidebar { display: none !important; }
        }

        @media (min-width: 1200px) {
          .report-body-offset { margin-left: 220px; }
          .no-sidebar-header { display: none !important; }
        }

        @media print {
          html, body {
            background: white !important;
            height: auto !important;
            overflow: visible !important;
          }

          body,
          .report-page,
          .report-body,
          .report-body-offset {
            background: white !important;
          }

          .report-page {
            min-height: 0 !important;
          }

          .no-print { display: none !important; }
          .report-body { padding: 40px !important; }

          /* Force background colors to print */
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }

          /* Chrome uses break-inside, not page-break-inside */
          .dna-section,
          .icon-inventory,
          .component-group,
          .component-thumb,
          .stats-row,
          .section-heading {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          /* Never break right after a heading */
          .section-heading {
            break-after: avoid !important;
            page-break-after: avoid !important;
          }

          /* Force each major section to start fresh if needed */
          h1, h2 {
            break-after: avoid !important;
            page-break-after: avoid !important;
          }

          /* Prevent orphaned single items */
          img {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }

        @media (max-width: 640px) {
          .stats-row { flex-wrap: wrap !important; gap: 20px !important; }
          .stats-row > div { border-right: none !important; padding-right: 0 !important; }
          .color-grid { grid-template-columns: repeat(3, 1fr) !important; }
          .typo-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>

      <div className="report-page" style={{ minHeight: "100vh", display: "flex", flexDirection: "row" }}>

        {/* ── Sidebar (desktop) ── */}
        <aside
          className="no-print sidebar"
          style={{
            padding: "80px 0 40px 32px",
            background: "transparent",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <button
            type="button"
            onClick={onReset}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              fontFamily: T.sans,
              fontSize: 14,
              fontWeight: 500,
              color: T.inkFaint,
              padding: "6px 8px",
              textAlign: "left",
              borderRadius: 6,
              transition: "color 0.15s, background 0.12s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = T.ink;
              e.currentTarget.style.background = T.ruleFaint;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = T.inkFaint;
              e.currentTarget.style.background = "transparent";
            }}
          >
            ← New scan
          </button>

          <div
            style={{
              fontFamily: "'Syne', sans-serif",
              fontWeight: 800,
              fontSize: 15,
              letterSpacing: "-0.02em",
              color: T.ink,
              marginTop: 16,
              marginBottom: 24,
            }}
          >
            Component<span style={{ color: T.accent }}>Census</span>
          </div>

          <nav style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minHeight: 0, overflowY: "auto" }}>
            {SECTIONS.filter((s) => activeSections.has(s.id)).map(({ id, label }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  className="sidebar-item"
                  tabIndex={-1}
                  onClick={() => scrollToSection(id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "4px 8px",
                    borderRadius: 6,
                    textAlign: "left",
                    width: "100%",
                  }}
                >
                  <span
                    style={{
                      width: active ? 8 : 6,
                      height: active ? 8 : 6,
                      borderRadius: "50%",
                      background: active ? T.accent : T.rule,
                      flexShrink: 0,
                      transition: "width 0.12s, height 0.12s, background 0.12s",
                    }}
                  />
                  <span
                    style={{
                      fontFamily: T.sans,
                      fontSize: 13,
                      color: active ? T.ink : T.inkLight,
                      fontWeight: active ? 700 : 400,
                    }}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>

          <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 24 }}>
            <button
              type="button"
              onClick={() => window.open(`/api/pdf/${data.id}`, "_blank")}
              style={{
                background: T.ink,
                border: "none",
                borderRadius: 6,
                padding: "6px 12px",
                fontFamily: T.sans,
                fontSize: 13,
                fontWeight: 600,
                color: "#fff",
                cursor: "pointer",
                transition: "opacity 0.15s",
                textAlign: "center",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.85")}
              onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
            >
              Download PDF
            </button>
            <button
              type="button"
              onClick={copyLink}
              style={{
                background: "none",
                border: `1px solid ${T.rule}`,
                borderRadius: 6,
                padding: "6px 12px",
                fontFamily: T.sans,
                fontSize: 13,
                color: T.inkLight,
                cursor: "pointer",
                transition: "all 0.15s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = T.ink;
                e.currentTarget.style.color = T.ink;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = T.rule;
                e.currentTarget.style.color = T.inkLight;
              }}
            >
              Copy link
            </button>
          </div>
        </aside>

        <div className="report-body-offset" style={{ flex: 1, minWidth: 0 }}>

        {/* ── Top bar (mobile / tablet) ── */}
        <header className="no-print no-sidebar-header" style={{
          position: "sticky",
          top: 0,
          zIndex: 100,
          background: "rgba(255,255,255,0.95)",
          backdropFilter: "blur(8px)",
          borderBottom: `1px solid ${T.rule}`,
          padding: "12px 40px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <button
              onClick={onReset}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                fontFamily: T.sans,
                fontSize: 14,
                fontWeight: 500,
                color: T.inkFaint,
                padding: 0,
                transition: "color 0.15s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = T.ink)}
              onMouseLeave={(e) => (e.currentTarget.style.color = T.inkFaint)}
            >
              ← New scan
            </button>
            <span style={{
              fontFamily: "'Syne', sans-serif",
              fontWeight: 800,
              fontSize: 18,
              letterSpacing: "-0.02em",
              color: T.ink,
            }}>
              Component<span style={{ color: T.accent }}>Census</span>
            </span>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              onClick={copyLink}
              style={{
                background: "none",
                border: `1px solid ${T.rule}`,
                borderRadius: 6,
                padding: "7px 14px",
                fontFamily: T.sans,
                fontSize: 13,
                color: T.inkLight,
                cursor: "pointer",
                transition: "all 0.15s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = T.ink;
                e.currentTarget.style.color = T.ink;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = T.rule;
                e.currentTarget.style.color = T.inkLight;
              }}
            >
              Copy link
            </button>
            <button
              onClick={() => window.open(`/api/pdf/${data.id}`, '_blank')}
              style={{
                background: T.ink,
                border: "none",
                borderRadius: 6,
                padding: "7px 14px",
                fontFamily: T.sans,
                fontSize: 13,
                fontWeight: 600,
                color: "#fff",
                cursor: "pointer",
                transition: "opacity 0.15s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.8")}
              onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
            >
              Download PDF
            </button>
          </div>
        </header>

        {/* ── Report body ── */}
        <div className="report-body" style={{
          maxWidth: 960,
          margin: "0 auto",
          padding: "64px 40px 120px",
        }}>

          {/* ── Cover block ── */}
          <div id="cover" style={{ marginBottom: 72 }}>
            {/* Eyebrow */}
            <div style={{
              fontFamily: T.mono,
              fontSize: 12,
              color: T.inkFaint,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              marginBottom: 20,
            }}>
              Component Census · {formatDate(data.scannedAt)}
            </div>

            {/* Title */}
            <h1 style={{
              fontFamily: T.display,
              fontWeight: 800,
              fontSize: "clamp(36px, 5vw, 72px)",
              lineHeight: 0.92,
              letterSpacing: "-0.04em",
              color: T.ink,
              margin: "0 0 16px",
            }}>
              {data.pageTitle || new URL(data.url).hostname}
            </h1>

            <a
              href={data.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontFamily: T.mono,
                fontSize: 13,
                color: T.inkFaint,
                textDecoration: "none",
                letterSpacing: "0.04em",
                display: "inline-block",
                marginBottom:
                  (data.dna.meta?.description?.trim() || data.dna.meta?.themeColor?.trim())
                    ? 20
                    : 40,
              }}
            >
              {data.url}
            </a>

            {(() => {
              const desc = data.dna.meta?.description?.trim();
              const theme = data.dna.meta?.themeColor?.trim();
              if (!desc && !theme) return null;
              return (
                <div style={{ marginBottom: 28 }}>
                  {desc && (
                    <p style={{
                      fontFamily: T.sans,
                      fontSize: 15,
                      color: T.inkLight,
                      maxWidth: 600,
                      lineHeight: 1.6,
                      margin: theme ? "0 0 16px 0" : "0",
                    }}>
                      {desc}
                    </p>
                  )}
                  {theme && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{
                        width: 12,
                        height: 12,
                        borderRadius: "50%",
                        background: theme,
                        border: `1px solid ${T.rule}`,
                        flexShrink: 0,
                      }} />
                      <span style={{ fontFamily: T.mono, fontSize: 13, color: T.inkLight }}>
                        Theme color
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Stats row */}
            <div className="stats-row" style={{
              display: "flex",
              gap: 0,
              paddingTop: 32,
              borderTop: `1.5px solid ${T.ink}`,
            }}>
              {[
                { n: data.dna.colors.length,   label: "Colors" },
                { n: data.dna.fonts.length,     label: "Font families" },
                { n: data.dna.spacing.length,   label: "Spacing values" },
                { n: data.dna.radii.length,     label: "Border radii" },
                { n: totalComponents,            label: "Components" },
              ].map(({ n, label }, i) => (
                <div key={label} style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  paddingLeft: i === 0 ? 0 : 32,
                  paddingRight: 32,
                  borderRight: `1px solid ${T.rule}`,
                }}>
                  <span style={{
                    fontFamily: T.display,
                    fontWeight: 700,
                    fontSize: 36,
                    letterSpacing: "-0.04em",
                    color: T.ink,
                    lineHeight: 1,
                  }}>
                    {n}
                  </span>
                  <span style={{ fontFamily: T.sans, fontSize: 13, color: T.inkFaint }}>
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* ── Section divider ── */}
          <div id="tokens" style={{
            fontFamily: T.display,
            fontWeight: 700,
            fontSize: 12,
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            color: T.inkFaint,
            marginBottom: 40,
            display: "flex",
            alignItems: "center",
            gap: 16,
          }}>
            <span style={{ color: T.accent }}>01</span>
            <span>Tokens</span>
            <div style={{ flex: 1, height: 1, background: T.rule }} />
          </div>

          <div id="colors">
            <ColorPalette colors={data.dna.colors} />
          </div>
          <div id="gradients">
            <Gradients gradients={data.dna.gradients ?? []} />
          </div>
          <div id="typography">
            <Typography fonts={data.dna.fonts} />
          </div>
          <div id="css-vars">
            <CssVariables cssVars={cssVars} />
          </div>
          <div id="spacing">
            <SpacingScale spacing={data.dna.spacing} />
          </div>
          <div id="layout">
            <LayoutSection layout={data.dna.layout} />
          </div>
          <div id="zindex">
            <ZIndex zIndex={data.dna.zIndex ?? []} />
          </div>
          <div id="breakpoints">
            <Breakpoints breakpoints={data.dna.breakpoints ?? []} />
          </div>
          <div id="radii">
            <Radii radii={data.dna.radii} />
          </div>
          <div id="shadows">
            <Shadows shadows={data.dna.shadows} />
          </div>

          {iconsGroup && <IconInventory group={iconsGroup} />}

          {/* ── Components section ── */}
          <div id="components">
            {componentSections.length > 0 && (
              <>
                <div style={{
                  fontFamily: T.display,
                  fontWeight: 700,
                  fontSize: 12,
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  color: T.inkFaint,
                  marginBottom: 40,
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                }}>
                  <span style={{ color: T.accent }}>02</span>
                  <span>Components</span>
                  <div style={{ flex: 1, height: 1, background: T.rule }} />
                </div>

                {componentSections.map((group, i) => (
                  <ComponentSection key={i} group={group} />
                ))}
              </>
            )}
          </div>

          {/* ── Footer ── */}
          <div style={{
            marginTop: 80,
            paddingTop: 24,
            borderTop: `1px solid ${T.rule}`,
            display: "flex",
            justifyContent: "space-between",
            fontFamily: T.mono,
            fontSize: 12,
            color: T.inkFaint,
            letterSpacing: "0.06em",
          }}>
            <span>ComponentCensus · Open source</span>
            <span>{data.url}</span>
          </div>
        </div>

        </div>
      </div>
    </>
  );
}