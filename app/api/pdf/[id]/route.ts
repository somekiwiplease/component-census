/**
 * GET /api/pdf/[id]
 * Generates a proper A4 PDF from a saved report using Playwright.
 * Returns the PDF as a downloadable file.
 */

import { NextRequest, NextResponse } from 'next/server';
import { chromium, type Browser } from 'playwright';
import { getReport } from '@/lib/db';
import { chromiumArgs } from '@/lib/egress-proxy';
import { pdfLimiter, claimBrowserSlot, clientKey, isReportId } from '@/lib/rate-limit';

export const maxDuration = 60;

/**
 * Where the PDF browser loads the report from. Fixed on the server rather than
 * taken from the request, so a forged Host header cannot point it elsewhere.
 */
const APP_ORIGIN = new URL(
  process.env.INTERNAL_APP_URL || `http://127.0.0.1:${process.env.PORT || 3000}`
).origin;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!isReportId(id)) {
    return NextResponse.json({ error: 'Invalid report ID.' }, { status: 400 });
  }

  const key = clientKey(req);
  if (pdfLimiter.isLimited(key)) {
    const retry = pdfLimiter.retryAfter(key);
    return NextResponse.json(
      { error: `Too many PDF exports. Please wait ${retry}s and try again.` },
      { status: 429, headers: { 'Retry-After': String(retry) } }
    );
  }

  const report = getReport(id);
  if (!report) {
    return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
  }

  const release = claimBrowserSlot();
  if (!release) {
    return NextResponse.json(
      { error: 'PDF export is busy right now. Please try again in a moment.' },
      { status: 503, headers: { 'Retry-After': '15' } }
    );
  }

  let browser: Browser | undefined;
  try {
    browser = await chromium.launch({ headless: true, args: chromiumArgs() });
    const context = await browser.newContext({ serviceWorkers: 'block' });
    // This browser only ever needs our own app; refuse everything else.
    await context.route('**/*', (route) =>
      route.request().url().startsWith(`${APP_ORIGIN}/`) ? route.continue() : route.abort('blockedbyclient')
    );
    const page = await context.newPage();

    // Report page loads data client-side; attach before navigation so we never miss the API response.
    const reportJson = page.waitForResponse(
      (r) =>
        r.request().method() === 'GET' &&
        r.status() === 200 &&
        r.url() === `${APP_ORIGIN}/api/report/${id}`,
      { timeout: 45_000 }
    );

    await page.goto(`${APP_ORIGIN}/report/${id}`, {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });

    await reportJson;
    await page.waitForSelector('.report-body', { timeout: 15_000 });
    await page.waitForTimeout(1_500);

    await page.addStyleTag({
      content: `
        .no-print { display: none !important; }
        * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        body { margin: 0 !important; padding: 0 !important; }
        .report-body { padding: 48px 56px 80px !important; max-width: 100% !important; }
      `,
    });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '0mm', bottom: '0mm', left: '0mm', right: '0mm' },
      displayHeaderFooter: false,
    });

    const hostname = (() => {
      try { return new URL(report.url).hostname.replace(/[^a-z0-9-]+/gi, '-'); }
      catch { return 'report'; }
    })();

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="componentcensus-${hostname}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    console.error('[pdf]', err);
    return NextResponse.json(
      { error: 'PDF generation failed. Try again or open the report in the browser.' },
      { status: 500 }
    );
  } finally {
    await browser?.close().catch(() => {});
    release();
  }
}
