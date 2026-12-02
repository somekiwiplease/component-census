/**
 * GET /api/report/[id]
 * Returns saved report JSON for shareable link pages.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getReport } from '@/lib/db';
import { isReportId } from '@/lib/rate-limit';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!isReportId(id)) {
    return NextResponse.json({ error: 'Invalid report ID.' }, { status: 400 });
  }

  const report = getReport(id);
  if (!report) {
    return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
  }

  return NextResponse.json(report, { headers: { 'Cache-Control': 'private, no-store' } });
}
