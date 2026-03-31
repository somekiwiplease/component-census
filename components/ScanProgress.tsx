"use client";

import { useEffect, useState } from "react";

const STEPS = [
  "Opening page in browser",
  "Extracting color tokens",
  "Mapping typography",
  "Reading spacing & radii",
  "Finding buttons",
  "Finding inputs & forms",
  "Finding cards & containers",
  "Finding navigation",
  "Clustering similar components",
  "Building your report",
];

export default function ScanProgress({ url }: { url: string }) {
  const [step, setStep] = useState(0);
  const [dots, setDots] = useState("");

  useEffect(() => {
    const si = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1800);
    const di = setInterval(() => setDots((d) => (d.length >= 3 ? "" : d + ".")), 400);
    return () => { clearInterval(si); clearInterval(di); };
  }, []);

  const progress = ((step + 1) / STEPS.length) * 100;

  return (
    <>
      <style>{`
        @keyframes spin    { to { transform: rotate(360deg); } }
      `}</style>

      <div style={{
        minHeight: "100vh",
        background: "#0A0A0A",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "40px 24px",
        fontFamily: "var(--font-dm-sans), sans-serif",
      }}>

        {/* Logo */}
        <div style={{
          fontFamily: "var(--font-syne), sans-serif",
          fontWeight: 800,
          fontSize: 18,
          letterSpacing: "-0.02em",
          marginBottom: 64,
          color: "#2A2A2A",
        }}>
          Component<span style={{ color: "#FF4D00" }}>Census</span>
        </div>

        <div style={{ width: "100%", maxWidth: 440, textAlign: "center" }}>

          {/* Spinner orb */}
          <div style={{
            width: 72,
            height: 72,
            borderRadius: "50%",
            background: "conic-gradient(from 0deg, #FF4D00, #7C3AED, #0EA5E9, #FF4D00)",
            margin: "0 auto 44px",
            animation: "spin 2.5s linear infinite",
            boxShadow: "0 0 40px #FF4D0033",
          }} />

          <p style={{ fontSize: 11, color: "#333", letterSpacing: "0.07em", textTransform: "uppercase", marginBottom: 10 }}>
            Scanning
          </p>
          <p style={{ fontSize: 13, color: "#FF4D00", marginBottom: 36, wordBreak: "break-all", fontWeight: 500 }}>
            {url}
          </p>

          {/* Progress bar */}
          <div style={{ width: "100%", height: 2, background: "#1A1A1A", borderRadius: 2, marginBottom: 18, overflow: "hidden" }}>
            <div style={{
              height: "100%",
              width: `${progress}%`,
              background: "linear-gradient(90deg, #FF4D00, #7C3AED)",
              borderRadius: 2,
              transition: "width 1.6s ease",
            }} />
          </div>

          <p style={{ fontSize: 14, color: "#555", minHeight: 22 }}>
            {STEPS[step]}{dots}
          </p>
        </div>
      </div>
    </>
  );
}
