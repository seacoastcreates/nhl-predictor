import type { Metadata } from "next";
import { Barlow_Condensed, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SiteFooter, SiteHeader } from "./ui";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Wordmark only.
const display = Barlow_Condensed({ variable: "--font-barlow", subsets: ["latin"], weight: ["700"] });

export const metadata: Metadata = {
  title: "Open Net: NHL win probabilities, scored in public",
  description:
    "A machine-learning model predicts every NHL game each morning. Every prediction is locked at puck drop and graded against the result and the betting market.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <SiteHeader />
        <div className="flex-1">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
