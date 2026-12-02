/**
 * db.ts
 * SQLite via better-sqlite3. Single file, zero external services.
 * Reports are stored as JSON blobs and retrieved by ID for shareable links.
 */

import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import type { ReportData } from './types';

const DATA_DIR = path.join(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new Database(path.join(DATA_DIR, 'reports.db'));

// WAL mode for better concurrency
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS reports (
    id         TEXT    PRIMARY KEY,
    url        TEXT    NOT NULL,
    data       TEXT    NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_reports_created
    ON reports (created_at DESC);
`);

/**
 * Reports are shareable by link, so they should not live forever.
 * REPORT_TTL_DAYS sets how long they are kept (default 90; 0 keeps them forever).
 */
const TTL_DAYS = Number(process.env.REPORT_TTL_DAYS ?? 90);
const TTL_MS = Number.isFinite(TTL_DAYS) && TTL_DAYS > 0 ? TTL_DAYS * 86_400_000 : 0;

// Prepared statements
const stmtInsert = db.prepare(
  'INSERT INTO reports (id, url, data, created_at) VALUES (?, ?, ?, ?)'
);
const stmtGet = db.prepare(
  'SELECT data FROM reports WHERE id = ? AND created_at >= ?'
);
const stmtPrune = db.prepare('DELETE FROM reports WHERE created_at < ?');

function cutoff(): number {
  return TTL_MS ? Date.now() - TTL_MS : 0;
}

if (TTL_MS) stmtPrune.run(cutoff());

export function saveReport(report: ReportData): void {
  stmtInsert.run(report.id, report.url, JSON.stringify(report), Date.now());
  if (TTL_MS) stmtPrune.run(cutoff());
}

function normalizeReportRow(data: ReportData): ReportData {
  if (!data.dna) return data;
  if (!Array.isArray(data.dna.cssVars)) {
    data.dna.cssVars = [];
  }
  if (!data.dna.layout || !Array.isArray(data.dna.layout.containers) || !Array.isArray(data.dna.layout.tokens)) {
    data.dna.layout = {
      containers: [],
      tokens: [],
      usesGrid: false,
      usesFlex: false,
    };
  }
  if (!Array.isArray(data.dna.breakpoints)) {
    data.dna.breakpoints = [];
  }
  const m = data.dna.meta;
  if (!m || typeof m !== 'object') {
    data.dna.meta = { description: '', ogImage: '', favicon: '', themeColor: '' };
  } else {
    data.dna.meta = {
      description: typeof m.description === 'string' ? m.description : '',
      ogImage: typeof m.ogImage === 'string' ? m.ogImage : '',
      favicon: typeof m.favicon === 'string' ? m.favicon : '',
      themeColor: typeof m.themeColor === 'string' ? m.themeColor : '',
    };
  }
  if (Array.isArray(data.dna.fonts)) {
    for (const entry of data.dna.fonts) {
      const f = entry as typeof entry & { sizes?: string[] };
      if (!Array.isArray(f.scale)) {
        f.scale = (f.sizes ?? []).map((size) => ({ size }));
      }
      if (!Array.isArray(f.weights)) f.weights = [];
    }
  }
  return data;
}

export function getReport(id: string): ReportData | null {
  const row = stmtGet.get(id, cutoff()) as { data: string } | undefined;
  if (!row) return null;
  try {
    return normalizeReportRow(JSON.parse(row.data) as ReportData);
  } catch {
    return null;
  }
}
