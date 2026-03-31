"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Report from "@/components/Report";
import type { ReportData } from "@/lib/types";

/* ─── Loading screen ───────────────────────────────────────────── */
function LoadingScreen() {
  return (
    <div style={{
      minHeight: "100vh",
      background: "#0A0A0A",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 20,
      fontFamily: "system-ui, sans-serif",
    }}>
      <div style={{
        width: 40,
        height: 40,
        borderRadius: "50%",
        background: "conic-gradient(from 0deg, #FF4D00, #7C3AED, #0EA5E9, #FF4D00)",
        animation: "spin 1.8s linear infinite",
      }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <p style={{ fontSize: 13, color: "#444" }}>Loading report…</p>
    </div>
  );
}

/* ─── Not found screen ─────────────────────────────────────────── */
function NotFoundScreen() {
  return (
    <div style={{
      minHeight: "100vh",
      background: "#0A0A0A",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 24,
      fontFamily: "system-ui, sans-serif",
      textAlign: "center",
      padding: "40px 24px",
    }}>
      <div style={{
        fontFamily: "var(--font-syne), sans-serif",
        fontWeight: 800,
        fontSize: 18,
        letterSpacing: "-0.02em",
        color: "#2A2A2A",
        marginBottom: 32,
      }}>
        Component<span style={{ color: "#FF4D00" }}>Census</span>
      </div>

      <div style={{ fontSize: 80, lineHeight: 1, color: "#1A1A1A", fontWeight: 800 }}>
        404
      </div>
      <div>
        <p style={{ fontSize: 18, color: "#555", marginBottom: 8 }}>Report not found</p>
        <p style={{ fontSize: 13, color: "#333" }}>
          This report may have expired or the link might be incorrect.
        </p>
      </div>

      <Link
        href="/"
        style={{
          marginTop: 16,
          background: "#FF4D00",
          color: "#fff",
          border: "none",
          borderRadius: 10,
          padding: "12px 28px",
          fontSize: 14,
          fontWeight: 700,
          textDecoration: "none",
          fontFamily: "var(--font-syne), sans-serif",
          transition: "background 0.15s",
        }}
        onMouseEnter={(e) => (e.currentTarget.style.background = "#E03D00")}
        onMouseLeave={(e) => (e.currentTarget.style.background = "#FF4D00")}
      >
        Run a new census →
      </Link>
    </div>
  );
}

/* ─── Shareable report page ────────────────────────────────────── */
export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ReportData | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!id) return;

    fetch(`/api/report/${id}`)
      .then((res) => {
        if (res.status === 404) { setNotFound(true); return null; }
        if (!res.ok) throw new Error("fetch failed");
        return res.json();
      })
      .then((json) => { if (json) setData(json); })
      .catch(() => setNotFound(true));
  }, [id]);

  if (notFound) return <NotFoundScreen />;
  if (!data) return <LoadingScreen />;

  return (
    <Report
      data={data}
      onReset={() => { window.location.href = "/"; }}
    />
  );
}
