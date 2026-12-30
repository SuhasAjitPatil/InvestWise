import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "InvestWise — SIP Portfolio Diagnostic",
  description:
    "A privacy-first mutual fund and SIP portfolio diagnostic with deterministic insights and what-if projections.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
