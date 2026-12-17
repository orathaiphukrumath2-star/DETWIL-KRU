import type { Metadata } from "next";
import { Noto_Sans_Thai, Plus_Jakarta_Sans, Prompt } from "next/font/google";
import "./globals.css";
import "./work-page.css";
import "./library.css";
import "./supervision.css";

// Self-hosted at build time by next/font: no request to Google from the browser.
// Plus Jakarta Sans renders crisp international Latin & numerals; Thai falls back seamlessly.
const latinFont = Plus_Jakarta_Sans({
  weight: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-latin",
});

const bodyFont = Noto_Sans_Thai({
  weight: ["400", "500", "600", "700"],
  subsets: ["thai", "latin"],
  display: "swap",
  variable: "--font-body",
});

const displayFont = Prompt({
  weight: ["500", "600", "700", "800"],
  subsets: ["thai", "latin"],
  display: "swap",
  variable: "--font-display",
});

export const metadata: Metadata = {
  title: "DETWIL | ผลงานครูและนวัตกรรมการเรียนรู้ สพม.หนองคาย",
  description: "ระบบนิเวศดิจิทัลเพื่อพัฒนาผลงานครูและนวัตกรรมการเรียนรู้ สำนักงานเขตพื้นที่การศึกษามัธยมศึกษาหนองคาย",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      className={`${latinFont.variable} ${bodyFont.variable} ${displayFont.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
