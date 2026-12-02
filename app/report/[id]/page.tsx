"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Masthead from "@/components/Masthead";
import Report from "@/components/Report";
import type { ReportData } from "@/lib/types";

function LoadingScreen() {
  return (
    <div className="status">
      <Masthead />
      <main className="status__main" aria-live="polite">
        <div className="status__empty">
          <p className="muted">Loading report…</p>
        </div>
      </main>
    </div>
  );
}

function NotFoundScreen() {
  return (
    <div className="status">
      <Masthead />
      <main className="status__main">
        <div className="status__empty">
          <span className="badge">404</span>
          <h1 className="status__title" style={{ marginTop: 14 }}>Report not found</h1>
          <p>
            Reports are stored in the local database of the machine that ran the scan. This one may
            have been cleared, or the link may be incomplete.
          </p>
          <Link href="/" className="btn btn--primary">Scan a page</Link>
        </div>
      </main>
    </div>
  );
}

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

  return <Report data={data} onReset={() => { window.location.href = "/"; }} />;
}
