"use client";

import { useState } from "react";
import ScanInput from "@/components/ScanInput";
import ScanProgress from "@/components/ScanProgress";
import Report from "@/components/Report";
import type { ReportData } from "@/lib/types";

type AppState = "home" | "scanning" | "report";

export default function Home() {
  const [state, setState] = useState<AppState>("home");
  const [url, setUrl] = useState("");
  const [report, setReport] = useState<ReportData | null>(null);
  const [scanError, setScanError] = useState("");

  async function handleScan(inputUrl: string) {
    setUrl(inputUrl);
    setScanError("");
    setState("scanning");

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: inputUrl }),
      });

      // Safely parse — if the server returned HTML (crash), don't blow up
      const text = await res.text();
      let json: { error?: string } & Partial<ReportData>;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error("The scanner returned an unexpected response. The page may have blocked headless browsers.");
      }

      if (!res.ok) {
        throw new Error(json.error || "Scan failed. Try a different URL.");
      }

      setReport(json as ReportData);
      setState("report");
    } catch (err) {
      console.error("[scan]", err);
      const message = err instanceof Error ? err.message : "Something went wrong. Try again.";
      setState("home");
      setScanError(message);
    }
  }

  function handleReset() {
    setState("home");
    setUrl("");
    setReport(null);
    setScanError("");
  }

  return (
    <main>
      {state === "home" && (
        <ScanInput onScan={handleScan} scanError={scanError} />
      )}
      {state === "scanning" && <ScanProgress url={url} />}
      {state === "report" && report && (
        <Report data={report} onReset={handleReset} />
      )}
    </main>
  );
}
