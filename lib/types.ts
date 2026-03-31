export interface ColorToken {
  hex: string;
  count: number;
  usages: string[]; // e.g. ["background", "text", "border"]
}

export interface FontScaleEntry {
  size: string; // e.g. "16px"
  lineHeight?: string; // unitless ratio e.g. "1.5"
  letterSpacing?: string; // e.g. "-0.02em"
}

export interface FontToken {
  family: string;
  weights: string[];
  count: number;
  scale: FontScaleEntry[];
}

export interface GradientToken {
  value: string;
  type: 'linear' | 'radial' | 'conic';
  /** Hex or rgb/hsl fragments extracted from the gradient */
  colors: string[];
  count: number;
}

export interface SpacingToken {
  value: string;
  count: number;
}

export interface ShadowToken {
  value: string;
  count: number;
}

export interface RadiusToken {
  value: string;
  count: number;
}

export interface CssVarEntry {
  name: string;
  value: string;
}

export interface ContainerWidth {
  value: string;
  count: number;
}

export interface LayoutToken {
  type: 'grid' | 'flex' | 'block';
  element: string;
  selector: string;
  columns?: number;
  gap?: string;
  maxWidth?: string;
  count: number;
}

export interface LayoutData {
  containers: ContainerWidth[];
  tokens: LayoutToken[];
  usesGrid: boolean;
  usesFlex: boolean;
}

export interface PageMeta {
  description: string;
  ogImage: string;
  favicon: string;
  themeColor: string;
}

export interface DesignDNA {
  colors: ColorToken[];
  fonts: FontToken[];
  spacing: SpacingToken[];
  radii: RadiusToken[];
  shadows: ShadowToken[];
  gradients: GradientToken[];
  cssVars: CssVarEntry[];
  layout: LayoutData;
  breakpoints: string[];
  zIndex: string[];
  meta: PageMeta;
}

export interface ComponentItem {
  screenshot: string; // base64
  tag: string;
  text?: string;
  styles: Record<string, string>;
}

export interface ComponentGroup {
  type: string; // "Button", "Input", "Card", etc.
  clusters: ComponentItem[][];
}

/** Full scan result. Layout / meta live on `dna` (breakpoints, meta). */
export interface ReportData {
  id: string;
  url: string;
  scannedAt: string;
  pageTitle: string;
  dna: DesignDNA;
  components: ComponentGroup[];
}
