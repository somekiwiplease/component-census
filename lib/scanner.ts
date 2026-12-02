/**
 * scanner.ts
 * Core Playwright engine. Loads a page, extracts design DNA and component
 * screenshots, then returns a fully structured ReportData object.
 */

import { chromium, type Browser, type Page } from 'playwright';
import { startEgressProxy, chromiumArgs } from './egress-proxy';
import { v4 as uuidv4 } from 'uuid';
import type {
  ReportData,
  DesignDNA,
  ComponentGroup,
  ComponentItem,
  ColorToken,
  FontToken,
  FontScaleEntry,
  GradientToken,
  SpacingToken,
  RadiusToken,
  ShadowToken,
  LayoutToken,
  ContainerWidth,
  PageMeta,
} from './types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Convert rgb(r,g,b) or rgba(r,g,b,a) → #rrggbb. Returns null for transparent. */
function rgbToHex(raw: string): string | null {
  const m = raw.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m) return null;
  const a = m[4] !== undefined ? parseFloat(m[4]) : 1;
  if (a === 0) return null; // fully transparent
  const r = parseInt(m[1]);
  const g = parseInt(m[2]);
  const b = parseInt(m[3]);
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Normalise a px value string to a number. Returns null if not px. */
function pxToNum(val: string): number | null {
  const m = val.match(/^([\d.]+)px$/);
  return m ? parseFloat(m[1]) : null;
}

/** Pick the raw value with the highest observation count. */
function mostCommonRaw(pairs: [string, number][]): string | null {
  if (pairs.length === 0) return null;
  const sorted = [...pairs].sort((a, b) => b[1] - a[1]);
  return sorted[0]![0];
}

/** Unitless line-height ratio string, or undefined if out of range / unparseable. */
function lineHeightToRatio(lh: string, fontSizePx: number): string | undefined {
  const pxLh = pxToNum(lh);
  if (pxLh !== null && fontSizePx > 0) {
    const r = Math.round((pxLh / fontSizePx) * 100) / 100;
    if (r >= 0.5 && r <= 4) {
      return Number.isInteger(r) ? String(r) : String(r).replace(/\.?0+$/, "");
    }
    return undefined;
  }
  const t = lh.trim();
  if (/^-?[\d.]+$/.test(t)) {
    const r = parseFloat(t);
    if (!isNaN(r) && r >= 0.5 && r <= 4) {
      const x = Math.round(r * 100) / 100;
      return Number.isInteger(x) ? String(x) : String(x).replace(/\.?0+$/, "");
    }
  }
  return undefined;
}

/** Letter spacing as em string, or undefined if out of range / unparseable. */
function letterSpacingToEm(ls: string, fontSizePx: number): string | undefined {
  const t = ls.trim();
  const emMatch = t.match(/^(-?[\d.]+)em$/i);
  let em: number;
  if (emMatch) {
    em = parseFloat(emMatch[1]);
  } else {
    const px = pxToNum(t);
    if (px === null || fontSizePx <= 0) return undefined;
    em = px / fontSizePx;
  }
  const r = Math.round(em * 1000) / 1000;
  if (r < -0.2 || r > 0.2) return undefined;
  const s = `${r}`.replace(/\.?0+$/, "");
  return `${s}em`;
}

function buildFontScaleEntry(
  size: string,
  lhPairs: [string, number][],
  lsPairs: [string, number][]
): FontScaleEntry | null {
  const fontSizePx = pxToNum(size) ?? parseFloat(size);
  if (!fontSizePx || fontSizePx <= 0 || isNaN(fontSizePx)) return null;

  const entry: FontScaleEntry = { size };

  const lhRaw = mostCommonRaw(lhPairs);
  if (lhRaw) {
    const lh = lineHeightToRatio(lhRaw, fontSizePx);
    if (lh) entry.lineHeight = lh;
  }

  const lsRaw = mostCommonRaw(lsPairs);
  if (lsRaw) {
    const ls = letterSpacingToEm(lsRaw, fontSizePx);
    if (ls) entry.letterSpacing = ls;
  }

  return entry;
}

/** Merge layout tokens that share type + selector; keep first token’s fields, sum counts. Cap at 12. */
function dedupeLayoutTokens(tokens: LayoutToken[]): LayoutToken[] {
  const byKey = new Map<string, LayoutToken>();
  for (const t of tokens) {
    const k = `${t.type}\0${t.selector}`;
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, { ...t });
    } else {
      prev.count += t.count;
    }
  }
  return Array.from(byKey.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
}

// ─── DNA extraction ───────────────────────────────────────────────────────────

interface RawColor { raw: string; usages: string[] }
interface RawScaleEntry {
  size: string;
  /** [rawCssValue, observationCount][] sorted by count descending */
  lineHeights: [string, number][];
  letterSpacings: [string, number][];
}

interface RawFont {
  family: string;
  scaleEntries: RawScaleEntry[];
  weights: string[];
  count: number;
}
interface RawDNA {
  colors: RawColor[];
  fonts: RawFont[];
  spacing: { value: string; count: number }[];
  radii:   { value: string; count: number }[];
  shadows: { value: string; count: number }[];
  gradients: { value: string; count: number }[];
  zIndex: string[];
  cssVars: { name: string; value: string }[];
  layout: {
    containerEntries: { value: string; count: number }[];
    tokensTop: LayoutToken[];
    usesGrid: boolean;
    usesFlex: boolean;
  };
}

type DnaCore = Omit<DesignDNA, 'breakpoints' | 'meta'>;

function parseGradientColors(gradientValue: string): string[] {
  const colors: string[] = [];

  // Match hex colors
  const hexMatches = gradientValue.match(/#[0-9a-fA-F]{3,8}/g) ?? [];
  colors.push(...hexMatches);

  // Match rgb/rgba
  const rgbMatches = gradientValue.match(/rgba?\([^)]+\)/g) ?? [];
  colors.push(...rgbMatches);

  // Match hsl/hsla
  const hslMatches = gradientValue.match(/hsla?\([^)]+\)/g) ?? [];
  colors.push(...hslMatches);

  // Deduplicate
  return [...new Set(colors)];
}

async function extractDNA(page: Page): Promise<DnaCore> {
  // Runs entirely in the browser context
  const rawDNA: RawDNA = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('*')) as HTMLElement[];

    const colorUsage  = new Map<string, Set<string>>();
    const fontMap = new Map<
      string,
      {
        sizes: Map<
          string,
          { lineHeights: Map<string, number>; letterSpacings: Map<string, number> }
        >;
        weights: Set<string>;
        count: number;
      }
    >();
    const spacingMap  = new Map<string, number>();
    const radiusMap   = new Map<string, number>();
    const shadowMap   = new Map<string, number>();
    const gradientMap = new Map<string, number>();
    const zIndexSet   = new Set<string>();

    const addColor = (value: string, usage: string) => {
      if (!value || value === 'rgba(0, 0, 0, 0)' || value === 'transparent') return;
      if (!colorUsage.has(value)) colorUsage.set(value, new Set());
      colorUsage.get(value)!.add(usage);
    };

    const addCount = (map: Map<string, number>, key: string) => {
      if (!key || key === 'none' || key === 'normal' || key === 'auto' || key === '0px') return;
      map.set(key, (map.get(key) ?? 0) + 1);
    };

    const cssVars: { name: string; value: string }[] = [];
    const cssVarSeen = new Set<string>();

    const pushCssVar = (name: string, value: string) => {
      if (!name || !name.startsWith('--') || cssVarSeen.has(name)) return;
      cssVarSeen.add(name);
      cssVars.push({ name, value: value.trim() });
    };

    const inlineRoot = document.documentElement.style;
    for (let i = 0; i < inlineRoot.length; i++) {
      const prop = inlineRoot.item(i);
      if (prop) pushCssVar(prop, inlineRoot.getPropertyValue(prop));
    }

    function readRules(rules: CSSRuleList) {
      for (let i = 0; i < rules.length; i++) {
        const rule = rules[i];
        if (!rule) continue;

        if (rule.type === CSSRule.STYLE_RULE) {
          const styleRule = rule as CSSStyleRule;
          const sel = (styleRule.selectorText || '').trim();
          const targetsRoot = sel.split(',').some((s) => {
            const t = s.trim();
            return /^:root\b/i.test(t) || /^html\b/i.test(t) || t === '*';
          });
          if (targetsRoot) {
            const st = styleRule.style;
            for (let j = 0; j < st.length; j++) {
              const prop = st.item(j);
              if (prop) pushCssVar(prop, st.getPropertyValue(prop));
            }
          }
        }

        if (rule.type === CSSRule.MEDIA_RULE) {
          readRules((rule as CSSMediaRule).cssRules);
        }

        if (rule.type === CSSRule.SUPPORTS_RULE) {
          readRules((rule as CSSSupportsRule).cssRules);
        }

        if ((rule as CSSRule & { cssRules?: CSSRuleList }).cssRules) {
          try {
            readRules((rule as CSSRule & { cssRules: CSSRuleList }).cssRules);
          } catch {
            /* skip */
          }
        }
      }
    }

    for (let si = 0; si < document.styleSheets.length; si++) {
      try {
        const sheet = document.styleSheets[si];
        const rules = sheet.cssRules;
        readRules(rules);
      } catch {
        continue;
      }
    }

    const computed = window.getComputedStyle(document.documentElement);
    cssVars.forEach((entry) => {
      const computedVal = computed.getPropertyValue(entry.name).trim();
      if (computedVal && !entry.value.startsWith('var(')) {
        /* keep raw sheet value */
      } else if (computedVal) {
        entry.value = computedVal || entry.value;
      }
    });

    cssVars.sort((a, b) => a.name.localeCompare(b.name));
    const cappedCssVars = cssVars.slice(0, 200);

    type LayoutBucket = {
      count: number;
      tagCounts: Record<string, number>;
      selCounts: Record<string, number>;
      gapCounts: Record<string, number>;
      maxWCounts: Record<string, number>;
      columns?: number;
    };

    const maxWidthCounts: Record<string, number> = {};
    const gridBuckets: Record<string, LayoutBucket> = {};
    const flexBuckets: Record<string, LayoutBucket> = {};
    let usesGrid = false;
    let usesFlex = false;

    const bump = (rec: Record<string, number>, k: string) => {
      rec[k] = (rec[k] || 0) + 1;
    };

    const simplifiedSelector = (el: HTMLElement): string => {
      const tag = el.tagName.toLowerCase();
      let sel: string;
      if (el.id) {
        sel = '#' + String(el.id).replace(/\s/g, '');
      } else {
        const cls = typeof el.className === 'string' ? el.className.trim() : '';
        if (cls) sel = '.' + cls.split(/\s+/)[0]!;
        else sel = tag;
      }
      if (
        sel.startsWith('.') &&
        (sel.includes('=') ||
          sel.includes('+') ||
          sel.length > 42 ||
          /\.[a-zA-Z0-9_-]{32,}/.test(sel))
      ) {
        return tag;
      }
      return sel;
    };

    const countGridColumns = (template: string): number | undefined => {
      if (!template || template === 'none') return undefined;
      const t = template.trim();
      const m = t.match(/repeat\s*\(\s*(\d+)/i);
      if (m) return parseInt(m[1], 10);
      const parts = t.split(/\s+/).filter((p) => p && p !== 'none');
      return parts.length > 0 ? parts.length : undefined;
    };

    const topKey = (counts: Record<string, number>): string => {
      let best = '';
      let n = 0;
      for (const [k, v] of Object.entries(counts)) {
        if (v > n) {
          n = v;
          best = k;
        }
      }
      return best;
    };

    all.forEach((el) => {
      const rect = el.getBoundingClientRect();
      // Skip invisible / zero-size elements
      if (rect.width === 0 && rect.height === 0) return;
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'META') return;

      const s = window.getComputedStyle(el);

      // Colors
      addColor(s.color, 'text');
      addColor(s.backgroundColor, 'background');
      addColor(s.borderTopColor, 'border');
      addColor(s.outlineColor, 'outline');
      addColor(s.caretColor, 'caret');

      const bgImage = s.backgroundImage;
      if (bgImage && bgImage !== 'none') {
        if (
          bgImage.includes('linear-gradient') ||
          bgImage.includes('radial-gradient') ||
          bgImage.includes('conic-gradient')
        ) {
          gradientMap.set(bgImage, (gradientMap.get(bgImage) ?? 0) + 1);
        }
      }

      // Typography (leaf text nodes only)
      const text = el.textContent?.trim() ?? '';
      if (text.length > 0 && el.children.length === 0) {
        const family = s.fontFamily.split(',')[0].trim().replace(/['"]/g, '');
        if (family && family !== 'inherit') {
          if (!fontMap.has(family)) {
            fontMap.set(family, {
              sizes: new Map(),
              weights: new Set(),
              count: 0,
            });
          }
          const fd = fontMap.get(family)!;
          const sz = s.fontSize;
          if (!fd.sizes.has(sz)) {
            fd.sizes.set(sz, { lineHeights: new Map(), letterSpacings: new Map() });
          }
          const sizeEntry = fd.sizes.get(sz)!;
          if (s.lineHeight && s.lineHeight !== 'normal') {
            const h = s.lineHeight;
            sizeEntry.lineHeights.set(h, (sizeEntry.lineHeights.get(h) ?? 0) + 1);
          }
          const ls = s.letterSpacing;
          if (ls && ls !== 'normal' && ls !== '0px') {
            sizeEntry.letterSpacings.set(ls, (sizeEntry.letterSpacings.get(ls) ?? 0) + 1);
          }
          fd.weights.add(s.fontWeight);
          fd.count++;
        }
      }

      // Spacing
      ([
        'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
        'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
        'gap', 'rowGap', 'columnGap',
      ] as const).forEach((prop) => {
        const v = s[prop];
        if (typeof v === 'string') addCount(spacingMap, v);
      });

      // Border radius
      addCount(radiusMap, s.borderRadius);

      // Box shadows
      addCount(shadowMap, s.boxShadow);

      const zi = s.zIndex;
      if (zi && zi !== 'auto' && zi !== '0') {
        zIndexSet.add(zi);
      }

      // Layout: max-width containers (600–1600px)
      const mwRaw = s.maxWidth;
      if (mwRaw && mwRaw !== 'none' && mwRaw.endsWith('px')) {
        const px = parseFloat(mwRaw);
        if (!Number.isNaN(px) && px >= 600 && px <= 1600) {
          maxWidthCounts[mwRaw] = (maxWidthCounts[mwRaw] || 0) + 1;
        }
      }

      const disp = s.display;
      if (disp === 'grid' || disp === 'inline-grid') {
        usesGrid = true;
        const template = (s.gridTemplateColumns || 'none').trim().replace(/\s+/g, ' ');
        const gKey = template;
        const gapVal = s.gap && s.gap !== 'normal' ? s.gap : '';
        const tag = el.tagName.toLowerCase();
        const sel = simplifiedSelector(el);
        const mwm = s.maxWidth;
        const cols = countGridColumns(s.gridTemplateColumns || '');

        if (!gridBuckets[gKey]) {
          gridBuckets[gKey] = {
            count: 0,
            tagCounts: {},
            selCounts: {},
            gapCounts: {},
            maxWCounts: {},
            columns: cols,
          };
        }
        const gb = gridBuckets[gKey];
        gb.count++;
        bump(gb.tagCounts, tag);
        bump(gb.selCounts, sel);
        if (gapVal) bump(gb.gapCounts, gapVal);
        if (mwm && mwm !== 'none') bump(gb.maxWCounts, mwm);
      }

      if (disp === 'flex' || disp === 'inline-flex') {
        usesFlex = true;
        const dir = s.flexDirection || 'row';
        const gapVal =
          s.gap && s.gap !== 'normal'
            ? s.gap
            : [s.rowGap, s.columnGap]
                .filter((x) => x && x !== 'normal')
                .join(' ')
                .trim() || '';
        const fKey = dir + '\0' + gapVal;
        const tag = el.tagName.toLowerCase();
        const sel = simplifiedSelector(el);
        const mwm = s.maxWidth;

        if (!flexBuckets[fKey]) {
          flexBuckets[fKey] = {
            count: 0,
            tagCounts: {},
            selCounts: {},
            gapCounts: {},
            maxWCounts: {},
          };
        }
        const fb = flexBuckets[fKey];
        fb.count++;
        bump(fb.tagCounts, tag);
        bump(fb.selCounts, sel);
        if (gapVal) bump(fb.gapCounts, gapVal);
        if (mwm && mwm !== 'none') bump(fb.maxWCounts, mwm);
      }
    });

    const layoutTokenCandidates: Array<{
      type: 'grid' | 'flex';
      element: string;
      selector: string;
      columns?: number;
      gap?: string;
      maxWidth?: string;
      count: number;
    }> = [];

    for (const data of Object.values(gridBuckets)) {
      const gapK = topKey(data.gapCounts);
      const mwK = topKey(data.maxWCounts);
      layoutTokenCandidates.push({
        type: 'grid',
        element: topKey(data.tagCounts) || 'div',
        selector: topKey(data.selCounts) || 'div',
        columns: data.columns,
        gap: gapK || undefined,
        maxWidth: mwK && mwK !== 'none' ? mwK : undefined,
        count: data.count,
      });
    }

    for (const data of Object.values(flexBuckets)) {
      const gapK = topKey(data.gapCounts);
      const mwK = topKey(data.maxWCounts);
      layoutTokenCandidates.push({
        type: 'flex',
        element: topKey(data.tagCounts) || 'div',
        selector: topKey(data.selCounts) || 'div',
        gap: gapK || undefined,
        maxWidth: mwK && mwK !== 'none' ? mwK : undefined,
        count: data.count,
      });
    }

    layoutTokenCandidates.sort((a, b) => b.count - a.count);
    const tokensTop = layoutTokenCandidates.slice(0, 10);

    const containerEntries = Object.entries(maxWidthCounts).map(([value, count]) => ({
      value,
      count,
    }));

    return {
      colors: Array.from(colorUsage.entries()).map(([raw, usages]) => ({
        raw,
        usages: Array.from(usages),
      })),
      fonts: Array.from(fontMap.entries()).map(([family, d]) => ({
        family,
        scaleEntries: Array.from(d.sizes.entries()).map(([size, entry]) => ({
          size,
          lineHeights: Array.from(entry.lineHeights.entries()).sort((a, b) => b[1] - a[1]),
          letterSpacings: Array.from(entry.letterSpacings.entries()).sort(
            (a, b) => b[1] - a[1]
          ),
        })),
        weights: Array.from(d.weights),
        count: d.count,
      })),
      spacing: Array.from(spacingMap.entries())
        .map(([value, count]) => ({ value, count })),
      radii: Array.from(radiusMap.entries())
        .map(([value, count]) => ({ value, count })),
      shadows: Array.from(shadowMap.entries())
        .map(([value, count]) => ({ value, count })),
      gradients: Array.from(gradientMap.entries()).map(([value, count]) => ({
        value,
        count,
      })),
      zIndex: Array.from(zIndexSet),
      cssVars: cappedCssVars,
      layout: {
        containerEntries,
        tokensTop,
        usesGrid,
        usesFlex,
      },
    };
  });

  // ── Post-process ──────────────────────────────────────────────

  // Colors: convert to hex, deduplicate, sort by usage count
  const hexMap = new Map<string, { usages: Set<string>; count: number }>();
  for (const { raw: rawColor, usages } of rawDNA.colors) {
    const hex = rgbToHex(rawColor);
    if (!hex) continue;
    if (!hexMap.has(hex)) hexMap.set(hex, { usages: new Set(), count: 0 });
    const entry = hexMap.get(hex)!;
    usages.forEach((u) => entry.usages.add(u));
    entry.count++;
  }
  const colors: ColorToken[] = Array.from(hexMap.entries())
    .map(([hex, { usages, count }]) => ({ hex, usages: Array.from(usages), count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 40); // cap at 40 colors

  // Fonts: sort by usage count, keep top 10; type scale capped at 10, largest first
  const fonts: FontToken[] = rawDNA.fonts
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)
    .map(({ family, scaleEntries, weights, count }) => {
      const scale = scaleEntries
        .map((se) => buildFontScaleEntry(se.size, se.lineHeights, se.letterSpacings))
        .filter((e): e is FontScaleEntry => e != null)
        .sort((a, b) => (pxToNum(b.size) ?? 0) - (pxToNum(a.size) ?? 0))
        .slice(0, 10);
      return {
        family,
        weights: [...weights].sort(),
        count,
        scale,
      };
    });

  const gradients: GradientToken[] = rawDNA.gradients
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
    .map(({ value, count }) => ({
      value,
      type: value.includes('radial-gradient')
        ? 'radial'
        : value.includes('conic-gradient')
          ? 'conic'
          : 'linear',
      colors: parseGradientColors(value),
      count,
    }));

  const zIndex: string[] = rawDNA.zIndex
    .map(Number)
    .filter((n) => !isNaN(n) && n > 0 && n < 10_000)
    .sort((a, b) => a - b)
    .map(String);

  // Spacing: parse to numbers, unique values, sort ascending, top 20
  const spacingNums = new Map<number, number>();
  for (const { value, count } of rawDNA.spacing) {
    const n = pxToNum(value);
    if (n !== null && n > 0 && n <= 200) {
      spacingNums.set(n, (spacingNums.get(n) ?? 0) + count);
    }
  }
  const spacing: SpacingToken[] = Array.from(spacingNums.entries())
    .sort(([a], [b]) => a - b)
    .slice(0, 20)
    .map(([n, count]) => ({ value: `${n}px`, count }));

  // Radii: sort by count, top 10
  const radii: RadiusToken[] = rawDNA.radii
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // Shadows: sort by count, top 8
  const shadows: ShadowToken[] = rawDNA.shadows
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const containers: ContainerWidth[] = [...rawDNA.layout.containerEntries]
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const layoutTokens = dedupeLayoutTokens(rawDNA.layout.tokensTop);

  return {
    colors,
    fonts,
    spacing,
    radii,
    shadows,
    gradients,
    cssVars: rawDNA.cssVars,
    layout: {
      containers,
      tokens: layoutTokens,
      usesGrid: rawDNA.layout.usesGrid,
      usesFlex: rawDNA.layout.usesFlex,
    },
    zIndex,
  };
}

// ─── Meta & breakpoints ───────────────────────────────────────────────────────

async function extractMeta(page: Page): Promise<PageMeta> {
  return page.evaluate(() => {
    const description =
      (
        document.querySelector('meta[name="description"]') as HTMLMetaElement | null
      )?.content ?? '';
    const ogImage =
      (
        document.querySelector('meta[property="og:image"]') as HTMLMetaElement | null
      )?.content ?? '';
    const themeColor =
      (
        document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null
      )?.content ?? '';
    const icon = document.querySelector(
      'link[rel="icon"], link[rel="shortcut icon"]'
    ) as HTMLLinkElement | null;
    const favicon = icon?.href ?? '';
    return {
      description,
      ogImage,
      favicon,
      themeColor,
    };
  });
}

async function extractBreakpoints(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const pxSet = new Set<number>();
    for (let si = 0; si < document.styleSheets.length; si++) {
      let sheet: CSSStyleSheet;
      try {
        sheet = document.styleSheets[si];
      } catch {
        continue;
      }
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (let ri = 0; ri < rules.length; ri++) {
        const rule = rules[ri];
        if (rule.type !== CSSRule.MEDIA_RULE) continue;
        const text = (rule as CSSMediaRule).conditionText || '';
        const re = /(\d+)px/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(text)) !== null) {
          const n = parseInt(m[1], 10);
          if (n >= 320 && n <= 1920) pxSet.add(n);
        }
      }
    }
    return Array.from(pxSet)
      .sort((a, b) => a - b)
      .map((n) => `${n}px`);
  });
}

// ─── Component extraction ─────────────────────────────────────────────────────

/** Cluster items by matching background-color + border-radius */
function clusterComponents(items: ComponentItem[]): ComponentItem[][] {
  if (items.length === 0) return [];
  const clusters: ComponentItem[][] = [];
  const used = new Set<number>();

  items.forEach((item, i) => {
    if (used.has(i)) return;
    const cluster: ComponentItem[] = [item];
    used.add(i);
    items.forEach((other, j) => {
      if (i === j || used.has(j)) return;
      const sameStyle =
        item.styles.backgroundColor === other.styles.backgroundColor &&
        item.styles.borderRadius     === other.styles.borderRadius &&
        item.styles.borderWidth      === other.styles.borderWidth;
      if (sameStyle) { cluster.push(other); used.add(j); }
    });
    clusters.push(cluster);
  });

  return clusters;
}

const ICON_SIZE_BUCKETS: number[] = [12, 16, 20, 24, 28, 32, 40, 48];

function nearestIconBucket(size: number): number {
  let best = ICON_SIZE_BUCKETS[0]!;
  let bestDist = Math.abs(size - best);
  for (const b of ICON_SIZE_BUCKETS) {
    const d = Math.abs(size - b);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

/** Group icon items by `styles.iconSizeBucket` (e.g. "24px"). Clusters follow bucket order. */
function clusterIconsBySize(items: ComponentItem[]): ComponentItem[][] {
  if (items.length === 0) return [];
  const byBucket = new Map<string, ComponentItem[]>();
  for (const item of items) {
    const key = item.styles.iconSizeBucket ?? '0px';
    if (!byBucket.has(key)) byBucket.set(key, []);
    byBucket.get(key)!.push(item);
  }
  const ordered: ComponentItem[][] = [];
  for (const b of ICON_SIZE_BUCKETS) {
    const k = `${b}px`;
    const cluster = byBucket.get(k);
    if (cluster && cluster.length >= 2) ordered.push(cluster);
  }
  const known = new Set(ICON_SIZE_BUCKETS.map((b: number) => `${b}px`));
  for (const [k, cluster] of byBucket) {
    if (!known.has(k) && cluster.length >= 2) ordered.push(cluster);
  }
  return ordered;
}

function dedupeIconsByScreenshot(items: ComponentItem[]): ComponentItem[] {
  const seen = new Set<string>();
  const out: ComponentItem[] = [];
  for (const item of items) {
    if (seen.has(item.screenshot)) continue;
    seen.add(item.screenshot);
    out.push(item);
  }
  return out;
}

const ICON_EXTRACT_MAX = 60;

async function extractIcons(page: Page): Promise<ComponentItem[]> {
  const handles = await page.$$('svg');
  const items: ComponentItem[] = [];

  for (const handle of handles) {
    if (items.length >= ICON_EXTRACT_MAX) break;
    try {
      const visible = await handle.isVisible();
      if (!visible) continue;

      const box = await handle.boundingBox();
      if (!box || box.width <= 0 || box.height <= 0) continue;
      if (
        box.width < 12 ||
        box.height < 12 ||
        box.width > 64 ||
        box.height > 64
      ) {
        continue;
      }

      const size = Math.max(box.width, box.height);
      const bucket = nearestIconBucket(size);
      const screenshot = await handle.screenshot({ type: 'png' });

      const hasVisibleShapes = await handle.evaluate((el: Element) => {
        const paths = el.querySelectorAll(
          'path, circle, rect, ellipse, polygon, line, polyline'
        );
        return Array.from(paths).some((p) => {
          const s = window.getComputedStyle(p);
          if (
            s.display === 'none' ||
            s.visibility === 'hidden' ||
            parseFloat(s.opacity) === 0
          ) {
            return false;
          }
          const fill = s.fill;
          const stroke = s.stroke;
          const sw = parseFloat(s.strokeWidth || '0') || 0;
          const fillOk =
            fill &&
            fill !== 'none' &&
            fill !== 'transparent' &&
            !/^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/i.test(fill.trim());
          const strokeOk =
            sw > 0 &&
            stroke &&
            stroke !== 'none' &&
            stroke !== 'transparent';
          return fillOk || strokeOk;
        });
      });
      if (!hasVisibleShapes) continue;

      const styles = await handle.evaluate((el: Element) => {
        const s = window.getComputedStyle(el);
        return {
          backgroundColor: s.backgroundColor,
          borderRadius: s.borderRadius,
          borderWidth: s.borderWidth,
          color: s.color,
          fontSize: s.fontSize,
          fontWeight: s.fontWeight,
          padding: s.padding,
        };
      });

      items.push({
        screenshot: screenshot.toString('base64'),
        tag: 'svg',
        styles: {
          ...styles,
          iconSizeBucket: `${bucket}px`,
          width: `${Math.round(box.width)}px`,
          height: `${Math.round(box.height)}px`,
        },
      });
    } catch {
      // stale or screenshot failed
    }
  }

  return dedupeIconsByScreenshot(items);
}

async function screenshotElements(
  page: Page,
  selector: string,
  maxItems = 20
): Promise<ComponentItem[]> {
  const handles = await page.$$(selector);
  const items: ComponentItem[] = [];

  for (const handle of handles.slice(0, maxItems)) {
    try {
      const visible = await handle.isVisible();
      if (!visible) continue;

      const box = await handle.boundingBox();
      if (!box || box.width < 10 || box.height < 6 || box.width > 1200 || box.height > 600) continue;

      const screenshot = await handle.screenshot({ type: 'png' });
      const styles     = await handle.evaluate((el: Element) => {
        const s = window.getComputedStyle(el);
        return {
          backgroundColor: s.backgroundColor,
          borderRadius:    s.borderRadius,
          borderWidth:     s.borderWidth,
          color:           s.color,
          fontSize:        s.fontSize,
          fontWeight:      s.fontWeight,
          padding:         s.padding,
        };
      });
      const tag  = await handle.evaluate((el: Element) => el.tagName.toLowerCase());
      const text = await handle.evaluate((el: Element) =>
        (el.textContent ?? '').trim().slice(0, 80)
      );

      items.push({
        screenshot: screenshot.toString('base64'),
        tag,
        text: text || undefined,
        styles,
      });
    } catch {
      // element may have become stale — skip
    }
  }

  return items;
}

async function extractComponents(page: Page): Promise<ComponentGroup[]> {
  const groups: ComponentGroup[] = [];

  // ── Buttons
  const buttonSel = [
    'button:not([disabled])',
    '[role="button"]',
    'input[type="submit"]',
    'input[type="button"]',
    'a[class*="btn"]',
    'a[class*="button"]',
  ].join(', ');
  const buttons = await screenshotElements(page, buttonSel, 24);
  if (buttons.length > 0) {
    groups.push({ type: 'Buttons', clusters: clusterComponents(buttons) });
  }

  // ── Form inputs
  const inputSel = [
    'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"])',
    'textarea',
    'select',
  ].join(', ');
  const inputs = await screenshotElements(page, inputSel, 12);
  if (inputs.length > 0) {
    groups.push({ type: 'Form Inputs', clusters: clusterComponents(inputs) });
  }

  // ── Checkboxes & radios
  const checkSel = 'input[type="checkbox"], input[type="radio"]';
  const checks = await screenshotElements(page, checkSel, 8);
  if (checks.length > 0) {
    groups.push({ type: 'Checkboxes & Radios', clusters: [checks] });
  }

  // ── Navigation
  const navSel = 'nav, header nav, [role="navigation"]';
  const navs = await screenshotElements(page, navSel, 4);
  if (navs.length > 0) {
    groups.push({ type: 'Navigation', clusters: [navs] });
  }

  // ── Badges / chips
  const badgeSel = [
    '[class*="badge"]',
    '[class*="chip"]',
    '[class*="tag"]',
    '[class*="label"]',
    '[class*="pill"]',
  ].join(', ');
  const badges = await screenshotElements(page, badgeSel, 16);
  if (badges.length > 0) {
    groups.push({ type: 'Badges & Chips', clusters: clusterComponents(badges) });
  }

  // ── Cards
  const cardSel = [
    '[class*="card"]:not([class*="card-number"]):not([class*="card-icon"])',
    '[class*="tile"]:not([class*="fertile"])',
    '[class*="panel"]:not([class*="panel-icon"])',
    'article:not(script)',
  ].join(', ');
  const cards = await screenshotElements(page, cardSel, 12);
  if (cards.length > 0) {
    groups.push({ type: 'Cards', clusters: clusterComponents(cards) });
  }

  // ── Icons (inline SVGs in typical icon size range)
  const iconClusters = clusterIconsBySize(await extractIcons(page));
  if (iconClusters.length > 0) {
    groups.push({ type: 'Icons', clusters: iconClusters });
  }

  return groups;
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function scanPage(url: string): Promise<ReportData> {
  // Every request the browser makes (redirects, frames, scripts, sockets)
  // goes through the egress proxy, which refuses private addresses.
  const proxy = await startEgressProxy();
  let browser: Browser | undefined;

  try {
    browser = await chromium.launch({
      headless: true,
      args: chromiumArgs(),
      proxy: { server: proxy.server },
    });
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
    const page = await context.newPage();

    // Reasonable viewport
    await page.setViewportSize({ width: 1440, height: 900 });

    // Polite user-agent
    await page.setExtraHTTPHeaders({
      'User-Agent':
        'Mozilla/5.0 (compatible; ComponentCensus/1.0; +https://componentcensus.app)',
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });

    // Short pause for lazy-loaded content
    await page.waitForTimeout(1_500);

    const pageTitle = await page.title();

    const [dnaCore, components, meta, breakpoints] = await Promise.all([
      extractDNA(page),
      extractComponents(page),
      extractMeta(page),
      extractBreakpoints(page),
    ]);

    const dna: DesignDNA = {
      ...dnaCore,
      breakpoints,
      meta,
    };

    return {
      id: uuidv4(),
      url,
      scannedAt: new Date().toISOString(),
      pageTitle,
      dna,
      components,
    };
  } finally {
    await browser?.close().catch(() => {});
    await proxy.close();
  }
}
