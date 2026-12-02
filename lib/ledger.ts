/**
 * The census form's fixed schedule. Codes stay the same on every report
 * (A1 is always Colors), so an empty section reads "Nil" instead of vanishing.
 */

export interface LedgerSection {
  code: string;
  id: string;
  label: string;
  hint: string;
}

export const TOKEN_SECTIONS: LedgerSection[] = [
  { code: "A1", id: "colors", label: "Colors", hint: "Hex, usage, frequency" },
  { code: "A2", id: "typography", label: "Typography", hint: "Families, weights, scale" },
  { code: "A3", id: "spacing", label: "Spacing", hint: "Padding, margin, gap" },
  { code: "A4", id: "radii", label: "Radii", hint: "Drawn at actual size" },
  { code: "A5", id: "shadows", label: "Shadows", hint: "Rendered on a tile" },
  { code: "A6", id: "gradients", label: "Gradients", hint: "Linear, radial, conic" },
  { code: "A7", id: "layout", label: "Layout", hint: "Grid, flex, containers" },
  { code: "A8", id: "breakpoints", label: "Breakpoints", hint: "Media query widths" },
  { code: "A9", id: "zindex", label: "Z-index", hint: "Stacking values" },
  { code: "A10", id: "css-vars", label: "CSS variables", hint: "Custom properties" },
];

/** `type` matches the group names the scanner emits in lib/scanner.ts. */
export const COMPONENT_SECTIONS: (LedgerSection & { type: string })[] = [
  { code: "B1", type: "Buttons", id: "c-buttons", label: "Buttons", hint: "Buttons and CTAs" },
  { code: "B2", type: "Form Inputs", id: "c-inputs", label: "Form inputs", hint: "Fields and selects" },
  { code: "B3", type: "Checkboxes & Radios", id: "c-checks", label: "Checkboxes & radios", hint: "Choices and toggles" },
  { code: "B4", type: "Navigation", id: "c-nav", label: "Navigation", hint: "Nav bars and menus" },
  { code: "B5", type: "Cards", id: "c-cards", label: "Cards", hint: "Cards and containers" },
  { code: "B6", type: "Badges & Chips", id: "c-badges", label: "Badges & chips", hint: "Labels and tags" },
  { code: "B7", type: "Icons", id: "c-icons", label: "Icons", hint: "Grouped by size" },
];

export function slugId(type: string) {
  return "c-" + type.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export const REPO_URL = "https://github.com/somekiwiplease/component-census";
