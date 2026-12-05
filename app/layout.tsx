import type { Metadata } from "next";
import { Alice, Funnel_Sans, Geist_Mono } from "next/font/google";
import "./globals.css";
import { LabDropdown } from "@/features/lab/LabDropdown";

const funnelSans = Funnel_Sans({
  variable: "--font-funnel-sans",
  subsets: ["latin"],
});

const alice = Alice({
  variable: "--font-alice",
  weight: "400",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Goose",
  description: "Good people are closer than you think.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${funnelSans.variable} ${alice.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <LabDropdown />
      </body>
    </html>
  );
}
