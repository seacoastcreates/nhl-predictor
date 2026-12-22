import type { Metadata } from "next";
import { Bowlby_One, Geist, Geist_Mono, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { SiteFooter, SiteHeader } from "./ui";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Headlines and the big tiles.
const display = Bowlby_One({ variable: "--font-display-face", subsets: ["latin"], weight: ["400"] });
// The sentence on each game card.
const serif = Source_Serif_4({ variable: "--font-serif-face", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Open Net: NHL win probabilities, scored in public",
  description:
    "A machine-learning model predicts every NHL game each morning. Every prediction is locked at puck drop and graded against the result and the betting market.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${display.variable} ${serif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <SiteHeader />
        <div className="flex-1">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
