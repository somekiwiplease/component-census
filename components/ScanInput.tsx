"use client";

import { useState, FormEvent } from "react";

const EXAMPLES = ["stripe.com", "linear.app", "vercel.com"];

const S = {
  fcard: {
    background: "#141414",
    border: "1px solid #1E1E1E",
    borderRadius: 12,
    padding: "14px 18px",
  } as React.CSSProperties,
  flabel: {
    fontSize: 10,
    color: "#444",
    marginBottom: 8,
    letterSpacing: "0.06em",
    textTransform: "uppercase" as const,
  },
};

export default function ScanInput({
  onScan,
  scanError = "",
}: {
  onScan: (url: string) => void;
  scanError?: string;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  // Show API error if no local validation error is active
  const displayError = error || scanError;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const raw = value.trim();
    if (!raw) { setError("Enter a URL to scan."); return; }
    const full = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try { new URL(full); } catch { setError("That doesn't look like a valid URL."); return; }
    setError("");
    onScan(full);
  }

  return (
    <>
      <style>{`
        @keyframes floatA { 0%,100%{transform:translateY(0) rotate(-4deg)} 50%{transform:translateY(-12px) rotate(-2deg)} }
        @keyframes floatB { 0%,100%{transform:translateY(0) rotate(6deg)}  50%{transform:translateY(-8px) rotate(4deg)}  }
        @keyframes floatC { 0%,100%{transform:translateY(0) rotate(-2deg)} 50%{transform:translateY(-14px) rotate(2deg)} }
        @keyframes floatD { 0%,100%{transform:translateY(0) rotate(3deg)}  50%{transform:translateY(-10px) rotate(5deg)} }
        @keyframes floatE { 0%,100%{transform:translateY(0) rotate(-5deg)} 50%{transform:translateY(-16px) rotate(-3deg)} }
        @keyframes fadeUp { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:translateY(0)} }

        /* Tablet 601–1100px — shrink floaters to corners */
        @media (max-width:1100px) and (min-width:601px) {
          .f-colors  { top:12px!important; left:8px!important;  transform-origin:top left;   zoom:.72; }
          .f-type    { top:12px!important; right:8px!important; transform-origin:top right;  zoom:.72; }
          .f-btns    { bottom:12px!important; left:8px!important;  transform-origin:bottom left;  zoom:.72; }
          .f-spacing { bottom:12px!important; right:8px!important; transform-origin:bottom right; zoom:.72; }
          .f-radii   { display:none!important; }
          .hero-content { padding-left:160px!important; padding-right:160px!important; }
        }

        /* Mobile ≤600px — hide absolute floaters, show inline strip */
        @media (max-width:600px) {
          .f-abs { display:none!important; }
          .mobile-strip { display:flex!important; }
          .nav-inner { padding:16px 20px!important; }
          .hero-content { padding:20px 20px!important; }
          .footer-inner { padding:14px 20px!important; flex-direction:column!important; gap:4px!important; }
          .input-row { flex-direction:column!important; border-radius:12px!important; }
          .input-row input { border-bottom:1px solid #2A2A2A; }
          .input-row button { width:100%!important; justify-content:center; }
        }
      `}</style>

      {/* ── Page shell: exactly the viewport, no scroll ── */}
      <div style={{
        height: "100dvh",
        width: "100vw",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        background: "#0A0A0A",
      }}>

        {/* Nav */}
        <nav className="nav-inner" style={{
          flexShrink: 0,
          padding: "20px 48px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: "1px solid #141414",
          position: "relative",
          zIndex: 10,
        }}>
          <span style={{
            fontFamily: "var(--font-syne), sans-serif",
            fontWeight: 800, fontSize: 18,
            letterSpacing: "-0.02em", color: "#F0F0F0",
          }}>
            Component<span style={{ color: "#FF4D00" }}>Census</span>
          </span>
          <a
            href="https://github.com" target="_blank" rel="noopener noreferrer"
            style={{ fontSize: 13, color: "#888", textDecoration: "none", transition: "color 0.15s" }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "#F0F0F0")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "#888")}
          >
            GitHub ↗
          </a>
        </nav>

        {/* Hero — fills all remaining vertical space */}
        <div style={{
          flex: 1,
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          minHeight: 0,
        }}>

          {/* ── Floating cards (desktop & tablet) ── */}

          <div className="f-abs f-colors" style={{
            position: "absolute", top: "12%", left: "5%",
            animation: "floatA 5s ease-in-out infinite", opacity: 0.85,
          }}>
            <div style={S.fcard}>
              <div style={S.flabel}>Colors</div>
              <div style={{ display: "flex", gap: 6 }}>
                {["#FF4D00", "#7C3AED", "#0EA5E9", "#F0F0F0"].map((c) => (
                  <div key={c} style={{ width: 28, height: 28, borderRadius: 6, background: c }} />
                ))}
              </div>
            </div>
          </div>

          <div className="f-abs f-type" style={{
            position: "absolute", top: "8%", right: "6%",
            animation: "floatB 6s ease-in-out infinite", opacity: 0.85,
          }}>
            <div style={{ ...S.fcard, width: 180 }}>
              <div style={S.flabel}>Typography</div>
              <div style={{ fontFamily: "var(--font-syne)", fontSize: 22, fontWeight: 800, lineHeight: 1 }}>Aa</div>
              <div style={{ fontSize: 11, color: "#555", marginTop: 4 }}>Syne · 800 · 22px</div>
            </div>
          </div>

          <div className="f-abs f-btns" style={{
            position: "absolute", bottom: "14%", left: "4%",
            animation: "floatC 7s ease-in-out infinite", opacity: 0.85,
          }}>
            <div style={S.fcard}>
              <div style={S.flabel}>Buttons · 4 variants</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ background: "#FF4D00", color: "#fff", borderRadius: 6, padding: "6px 12px", fontSize: 11, fontWeight: 600 }}>Primary</span>
                <span style={{ border: "1px solid #333", color: "#F0F0F0", borderRadius: 6, padding: "5px 12px", fontSize: 11 }}>Secondary</span>
              </div>
            </div>
          </div>

          <div className="f-abs f-spacing" style={{
            position: "absolute", bottom: "12%", right: "5%",
            animation: "floatD 5.5s ease-in-out infinite", opacity: 0.85,
          }}>
            <div style={{ ...S.fcard, width: 170 }}>
              <div style={S.flabel}>Spacing</div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 3 }}>
                {[6, 10, 16, 24, 32, 40].map((h, i) => (
                  <div key={i} style={{ width: 6, height: h, background: "#7C3AED", borderRadius: 2 }} />
                ))}
                <span style={{ fontSize: 10, color: "#555", marginLeft: 4, alignSelf: "center" }}>4·8·16·24</span>
              </div>
            </div>
          </div>

          <div className="f-abs f-radii" style={{
            position: "absolute", top: "28%", right: "2%",
            animation: "floatE 8s ease-in-out infinite", opacity: 0.55,
          }}>
            <div style={{ ...S.fcard, width: 140 }}>
              <div style={S.flabel}>Radii</div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                {[2, 6, 99].map((r) => (
                  <div key={r} style={{ width: 22, height: 22, background: "#0EA5E9", borderRadius: r }} />
                ))}
              </div>
            </div>
          </div>

          {/* ── Centre content ── */}
          <div
            className="hero-content"
            style={{
              position: "relative",
              zIndex: 2,
              textAlign: "center",
              padding: "0 24px",
              width: "100%",
              maxWidth: 680,
              animation: "fadeUp 0.65s ease both",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "clamp(16px, 3vh, 32px)",
            }}
          >
            {/* Badge */}
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 8,
              background: "#FF4D001A", border: "1px solid #FF4D0033",
              borderRadius: 100, padding: "6px 16px",
              fontSize: 11, color: "#FF4D00",
              letterSpacing: "0.07em", textTransform: "uppercase",
            }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#FF4D00", display: "inline-block" }} />
              Open Source · Free Forever
            </div>

            {/* Headline */}
            <h1 style={{
              fontFamily: "var(--font-syne), sans-serif",
              fontWeight: 800,
              fontSize: "clamp(28px, 5vw, 62px)",
              lineHeight: 0.93,
              letterSpacing: "-0.04em",
              margin: 0,
            }}>
              Every design element.
              <br />
              <span style={{ color: "#FF4D00" }}>One report.</span>
            </h1>

            {/* Sub */}
            <p style={{
              fontWeight: 300,
              fontSize: "clamp(14px, 1.8vw, 17px)",
              color: "#666",
              maxWidth: 440,
              lineHeight: 1.65,
              margin: 0,
            }}>
              Paste any URL. Get a full visual inventory of every UI component
              and design token on that page. No install. No login.
            </p>

            {/* Mobile strip — only shown on ≤600px, inline in content flow */}
            <div
              className="mobile-strip"
              style={{
                display: "none",
                gap: 10,
                overflowX: "auto",
                width: "100%",
                WebkitOverflowScrolling: "touch",
                scrollbarWidth: "none",
                justifyContent: "flex-start",
              }}
            >
              {[
                {
                  label: "Colors",
                  content: (
                    <div style={{ display: "flex", gap: 4 }}>
                      {["#FF4D00", "#7C3AED", "#0EA5E9"].map((c) => (
                        <div key={c} style={{ width: 20, height: 20, borderRadius: 4, background: c }} />
                      ))}
                    </div>
                  ),
                },
                {
                  label: "Typography",
                  content: <div style={{ fontFamily: "var(--font-syne)", fontSize: 18, fontWeight: 800 }}>Aa</div>,
                },
                {
                  label: "Buttons",
                  content: (
                    <div style={{ background: "#FF4D00", color: "#fff", borderRadius: 5, padding: "4px 10px", fontSize: 10, fontWeight: 600 }}>
                      Primary
                    </div>
                  ),
                },
                {
                  label: "Radii",
                  content: (
                    <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      {[2, 6, 99].map((r) => (
                        <div key={r} style={{ width: 16, height: 16, background: "#0EA5E9", borderRadius: r }} />
                      ))}
                    </div>
                  ),
                },
              ].map(({ label, content }) => (
                <div key={label} style={{
                  flexShrink: 0,
                  background: "#141414",
                  border: "1px solid #1E1E1E",
                  borderRadius: 10,
                  padding: "10px 14px",
                }}>
                  <div style={{ fontSize: 9, color: "#444", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 6 }}>
                    {label}
                  </div>
                  {content}
                </div>
              ))}
            </div>

            {/* Input */}
            <form onSubmit={handleSubmit} style={{ width: "100%", maxWidth: 580 }}>
              <div
                className="input-row"
                style={{
                  display: "flex",
                  background: "#141414",
                  border: `1px solid ${displayError ? "#FF4D00" : "#2A2A2A"}`,
                  borderRadius: 12,
                  overflow: "hidden",
                  transition: "border-color 0.2s",
                }}
              >
                <input
                  type="text"
                  value={value}
                  onChange={(e) => { setValue(e.target.value); setError(""); }}
                  placeholder="stripe.com"
                  autoComplete="off"
                  spellCheck={false}
                  style={{
                    flex: 1, minWidth: 0,
                    background: "transparent", border: "none", outline: "none",
                    padding: "17px 20px", fontSize: 16,
                    color: "#F0F0F0", fontFamily: "var(--font-dm-sans), sans-serif",
                  }}
                />
                <button
                  type="submit"
                  style={{
                    flexShrink: 0,
                    background: "#FF4D00", color: "#fff",
                    border: "none", padding: "17px 26px",
                    fontSize: 15, fontFamily: "var(--font-syne), sans-serif",
                    fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
                    transition: "background 0.15s",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#E03D00")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "#FF4D00")}
                >
                  Run Census →
                </button>
              </div>

              {displayError && (
                <p style={{ color: "#FF4D00", fontSize: 13, marginTop: 8, textAlign: "left", fontFamily: "var(--font-dm-sans)" }}>
                  {displayError}
                </p>
              )}

              <div style={{ display: "flex", gap: 8, marginTop: 14, justifyContent: "center", alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, color: "#333" }}>Try:</span>
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setValue(ex)}
                    style={{
                      background: "none", border: "1px solid #222",
                      borderRadius: 100, padding: "4px 14px",
                      fontSize: 12, color: "#555", cursor: "pointer",
                      fontFamily: "var(--font-dm-sans)", transition: "all 0.15s",
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#FF4D00"; e.currentTarget.style.color = "#FF4D00"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.borderColor = "#222"; e.currentTarget.style.color = "#555"; }}
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </form>

          </div>
        </div>

        {/* Footer */}
        <footer className="footer-inner" style={{
          flexShrink: 0,
          padding: "16px 48px",
          borderTop: "1px solid #111",
          display: "flex",
          justifyContent: "space-between",
          fontSize: 12,
          color: "#555",
          fontFamily: "var(--font-dm-sans)",
        }}>
          <span>ComponentCensus</span>
          <span>Open source · MIT License</span>
        </footer>

      </div>
    </>
  );
}
