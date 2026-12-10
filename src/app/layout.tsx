import type { Metadata } from "next";
import { Urbanist, Bodoni_Moda, JetBrains_Mono, Anek_Latin, Anek_Kannada, Anek_Devanagari } from "next/font/google";
import "./globals.css";

const urbanist = Urbanist({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-urbanist",
});

const bodoniModa = Bodoni_Moda({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-bodoni",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
});

// Simple seller view: Anek by Ek Type, one design across Latin, Kannada and Devanagari.
const anekLatin = Anek_Latin({ subsets: ["latin"], axes: ["wdth"], variable: "--font-anek" });
const anekKannada = Anek_Kannada({ subsets: ["kannada"], axes: ["wdth"], variable: "--font-anek-kn" });
const anekDevanagari = Anek_Devanagari({ subsets: ["devanagari"], axes: ["wdth"], variable: "--font-anek-dv" });

export const metadata: Metadata = {
  title: "GeM-Ready — Bid Compliance & Packet Builder",
  description:
    "Deterministic GeM tender eligibility audit, verified document vault, and ordered technical bid packet assembly.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${urbanist.variable} ${bodoniModa.variable} ${jetbrainsMono.variable} ${anekLatin.variable} ${anekKannada.variable} ${anekDevanagari.variable}`}
    >
      <body className="min-h-screen antialiased selection:bg-[#1B4332] selection:text-[#FAF7F0]">
        {children}
      </body>
    </html>
  );
}
