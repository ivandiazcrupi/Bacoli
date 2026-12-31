import { Inter, Lora } from "next/font/google";
import type { ReactNode } from "react";

// Tipografía de los informes de BACOLI (la misma del informe de Meta Ads): Lora para títulos y lectura, Inter para datos.
const lora = Lora({ subsets: ["latin"], variable: "--font-lora", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export default function LayoutReportes({ children }: { children: ReactNode }) {
  return <div className={`${lora.variable} ${inter.variable}`}>{children}</div>;
}
