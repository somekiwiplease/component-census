"use client";

import { useEffect, useState } from "react";
import Masthead from "./Masthead";

// The scan is a single request, so these steps advance on a timer and the
// last one holds until the response arrives.
const STEPS = [
  "Opening the page in a headless browser",
  "Extracting colors",
  "Mapping typography",
  "Reading spacing, radii and shadows",
  "Finding buttons",
  "Finding inputs and forms",
  "Finding cards and containers",
  "Finding navigation",
  "Grouping similar components",
  "Building your report",
];

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

function Check() {
  return (
    <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2.5 6.2l2.3 2.3 4.7-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function ScanProgress({ url }: { url: string }) {
  const [step, setStep] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const si = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1800);
    const ti = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 250);
    return () => { clearInterval(si); clearInterval(ti); };
  }, []);

  const pct = Math.round(((step + 0.5) / STEPS.length) * 100);

  return (
    <div className="status">
      <Masthead />
      <main className="status__main">
        <div className="panel status__card" aria-live="polite">
          <div className="status__top">
            <div className="status__label">
              <span>Scanning</span>
              <span className="mono num">{elapsed}s</span>
            </div>
            <h1 className="status__title">{hostOf(url)}</h1>
            <div className="status__url">{url}</div>
            <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="progress__bar" style={{ width: `${pct}%` }} />
            </div>
          </div>

          <ol className="steps">
            {STEPS.map((label, i) => {
              const state = i < step ? "done" : i === step ? "current" : "todo";
              return (
                <li key={label} data-state={state} aria-current={state === "current" ? "step" : undefined}>
                  <span className="step-icon">{state === "done" && <Check />}</span>
                  {label}
                </li>
              );
            })}
          </ol>

          <p className="status__note">
            Most pages take 10–40 seconds. Some sites block headless browsers or require a login; if
            that happens you&rsquo;ll see the reason on the home page.
          </p>
        </div>
      </main>
    </div>
  );
}
