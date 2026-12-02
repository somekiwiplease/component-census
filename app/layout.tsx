import type { Metadata } from "next";
import { headers } from "next/headers";
import { Geist } from "next/font/google";
import "./globals.css";
import "./report.css";

const sans = Geist({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["300", "400", "500"],
});

export const metadata: Metadata = {
  title: "Component Census — Every design token and component on a page",
  description:
    "Paste any URL and get a full inventory of every UI component and design token in use. Free, open source.",
  openGraph: {
    title: "Component Census",
    description: "Every design token and component on a page, in one report.",
    type: "website",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Reading headers renders each request dynamically, so Next.js can stamp
  // the per-request CSP nonce (set in middleware.ts) onto its scripts.
  await headers();
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}
