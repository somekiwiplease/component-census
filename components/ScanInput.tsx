"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Masthead, { GitHubIcon } from "./Masthead";
import { REPO_URL } from "@/lib/ledger";

const EXAMPLES = ["stripe.com", "linear.app", "vercel.com"];

const FEATURES: { name: string; desc: string; preview: ReactNode }[] = [
  {
    name: "Colors",
    desc: "Every hex value, grouped and sorted by how often it's used.",
    preview: (
      <div className="pv-swatches">
        {["#2b2a26", "#8a6f5a", "#c4a98c", "#e6dccd", "#7d9177"].map((c) => (
          <span key={c} style={{ background: c }} />
        ))}
      </div>
    ),
  },
  {
    name: "Typography",
    desc: "Families, weights and the full size scale with line heights.",
    preview: (
      <div className="pv-type">
        {[40, 28, 18, 13].map((s) => (
          <div key={s} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <b style={{ fontSize: s }}>Ag</b>
            <small>{s}px</small>
          </div>
        ))}
      </div>
    ),
  },
  {
    name: "Spacing",
    desc: "Padding, margin and gap values drawn at actual size.",
    preview: (
      <div className="pv-bars">
        {[4, 8, 16, 24, 40].map((n) => (
          <div key={n}><span style={{ width: 22 }}>{n}</span><i style={{ width: n * 2.6 }} /></div>
        ))}
      </div>
    ),
  },
  {
    name: "Radii & shadows",
    desc: "Corner radii at real size and every box-shadow rendered.",
    preview: (
      <div style={{ display: "flex", gap: 18, alignItems: "center" }}>
        <div className="pv-radii">
          {[2, 8, 999].map((r) => <span key={r} style={{ borderRadius: r }} />)}
        </div>
        <div className="pv-shadows">
          <span style={{ boxShadow: "0 1px 2px rgba(43,42,38,.06), 0 10px 24px -6px rgba(43,42,38,.18)" }} />
        </div>
      </div>
    ),
  },
  {
    name: "Layout",
    desc: "Grid and flex patterns, container widths and breakpoints.",
    preview: (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 30px)", gap: 6 }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <span key={i} style={{ height: 22, borderRadius: 6, background: i < 4 ? "#dcd7cc" : "#fbfaf7" }} />
        ))}
      </div>
    ),
  },
  {
    name: "Components",
    desc: "Buttons, inputs, cards, nav and badges, screenshotted and grouped.",
    preview: (
      <div className="pv-components">
        <div className="row">
          <span className="pv-btn" style={{ background: "#2b2a26", color: "#f7f6f2" }}>Primary</span>
          <span className="pv-btn" style={{ border: "1px solid #d3cfc5" }}>Secondary</span>
        </div>
        <div className="row">
          <span className="pv-input">name@company.com</span>
          <span className="pv-chip">New</span>
        </div>
      </div>
    ),
  },
];

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <circle cx="10" cy="10" r="7.25" />
      <path d="M2.75 10h14.5M10 2.75c2 2.1 3 4.5 3 7.25s-1 5.15-3 7.25c-2-2.1-3-4.5-3-7.25s1-5.15 3-7.25z" />
    </svg>
  );
}

export default function ScanInput({
  onScan,
  scanError = "",
}: {
  onScan: (url: string) => void;
  scanError?: string;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const displayError = error || scanError;

  // "/" focuses the URL field from anywhere on the page.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const raw = value.trim();
    if (!raw) { setError("Enter a URL to scan."); inputRef.current?.focus(); return; }
    const full = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try { new URL(full); } catch { setError("That doesn't look like a valid URL."); return; }
    setError("");
    onScan(full);
  }

  function pickExample(ex: string) {
    setValue(ex);
    setError("");
    inputRef.current?.focus();
  }

  return (
    <div className="home">
      <Masthead>
        <a className="btn btn--ghost btn--sm" href={REPO_URL} target="_blank" rel="noopener noreferrer">
          <GitHubIcon /> <span className="hide-sm">GitHub</span>
        </a>
      </Masthead>

      <main className="home__main">
        <section className="hero">
          <span className="pill"><span className="pill__dot" />Free and open source · No sign-up</span>
          <h1 className="hero__title">Every design decision on a page, <em>quietly catalogued.</em></h1>
          <p className="hero__lede">
            Paste a URL and get a full inventory of its colors, type, spacing, radii, shadows and
            components. A neutral reference, with no scoring and no suggestions.
          </p>

          <form className="scan" onSubmit={handleSubmit} noValidate>
            <label htmlFor="scan-url" className="sr-only">Website URL</label>
            <div className="scan__box" data-error={displayError ? "" : undefined}>
              <span className="scan__icon"><SearchIcon /></span>
              <input
                ref={inputRef}
                id="scan-url"
                className="scan__input"
                type="text"
                inputMode="url"
                value={value}
                onChange={(e) => { setValue(e.target.value); setError(""); }}
                placeholder="Enter a website URL, e.g. stripe.com"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                autoFocus
                aria-invalid={displayError ? true : undefined}
                aria-describedby={displayError ? "scan-error" : undefined}
              />
              <button type="submit" className="btn btn--primary btn--lg">Scan page</button>
            </div>

            {displayError && (
              <p className="scan__error" id="scan-error" role="alert">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M8 1a7 7 0 100 14A7 7 0 008 1zm-.75 3.5h1.5v4.75h-1.5V4.5zM8 12.25a.9.9 0 110-1.8.9.9 0 010 1.8z" />
                </svg>
                {displayError}
              </p>
            )}

            <div className="scan__below">
              <div className="examples">
                <span>Try</span>
                {EXAMPLES.map((ex) => (
                  <button key={ex} type="button" className="example" onClick={() => pickExample(ex)}>{ex}</button>
                ))}
              </div>
              <span className="hide-sm">Press <span className="kbd">/</span> to focus</span>
            </div>
          </form>
        </section>

        <section className="features" aria-labelledby="features-title">
          <div className="features__head">
            <div>
              <h2 className="features__title" id="features-title">What&rsquo;s in a report</h2>
              <p className="features__sub">One scrollable page you can share as a link or download as a PDF.</p>
            </div>
          </div>
          <div className="features__grid">
            {FEATURES.map((f) => (
              <div className="panel feature" key={f.name}>
                <div className="feature__preview" aria-hidden="true">{f.preview}</div>
                <div className="feature__body">
                  <div className="feature__name">{f.name}</div>
                  <p className="feature__desc">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="footer">
        <span>Reports are stored locally in ./data.</span>
        <span>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">Component Census</a> · MIT License
        </span>
      </footer>
    </div>
  );
}
