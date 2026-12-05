import { Archivo, IBM_Plex_Mono, Noto_Naskh_Arabic, Noto_Nastaliq_Urdu } from "next/font/google";

/** One variable family for display (expanded) and UI (normal width). Self-hosted by next/font. */
export const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });
export const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

/**
 * Urdu. Naskh for interface text (compact, legible at small sizes in dense
 * tables) and Nastaliq, the script Pakistani readers expect, for headings.
 * Not preloaded: the browser only fetches them when Urdu is active.
 */
export const naskh = Noto_Naskh_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--font-naskh", display: "swap", preload: false });
export const nastaliq = Noto_Nastaliq_Urdu({ subsets: ["arabic"], weight: ["400", "700"], variable: "--font-nastaliq", display: "swap", preload: false });
