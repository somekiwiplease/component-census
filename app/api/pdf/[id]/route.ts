/**
 * GET /api/pdf/[id]
 * Generates a proper A4 PDF from a saved report using Playwright.
 * Returns the PDF as a downloadable file.
 */

import { NextRequest, NextResponse } from 'next/server';
import { chromium } from 'playwright';
import { getReport } from '@/lib/db';

export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!id || typeof id !== 'string' || id.length > 64) {
    return NextResponse.json({ error: 'Invalid report ID.' }, { status: 400 });
  }

  const report = getReport(id);
  if (!report) {
    return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
  }

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  try {
    const page = await browser.newPage();
    const baseUrl = req.nextUrl.origin;

    // Report page loads data client-side; attach before navigation so we never miss the API response.
    const reportJson = page.waitForResponse(
      (r) =>
        r.request().method() === 'GET' &&
        r.status() === 200 &&
        r.url().includes(`/api/report/${id}`),
      { timeout: 45_000 }
    );

    await page.goto(`${baseUrl}/report/${id}`, {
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
      try { return new URL(report.url).hostname.replace(/\./g, '-'); }
      catch { return 'report'; }
    })();

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="componentcensus-${hostname}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[pdf]', err);
    return NextResponse.json(
      { error: 'PDF generation failed. Try again or open the report in the browser.' },
      { status: 500 }
    );
  } finally {
    await browser.close();
  }
}
