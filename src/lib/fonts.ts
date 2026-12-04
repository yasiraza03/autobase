import { Archivo, IBM_Plex_Mono } from "next/font/google";

/** One variable family for display (expanded) and UI (normal width). Self-hosted by next/font. */
export const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });
export const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });
