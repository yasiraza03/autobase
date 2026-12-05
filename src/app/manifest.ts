import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Autobase — parts, stock & POS",
    short_name: "Autobase",
    description: "Parts intelligence, inventory, POS and accounts for car and motorcycle spare-parts businesses.",
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f6f7f9",
    theme_color: "#111827",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/512.png?maskable=1", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Point of sale", url: "/pos", icons: [{ src: "/icons/192.png", sizes: "192x192" }] },
      { name: "Find a part", url: "/parts", icons: [{ src: "/icons/192.png", sizes: "192x192" }] },
    ],
  };
}
