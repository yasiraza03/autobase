/** The app mark as a standalone SVG string (fixed colours: used for icons, not themed UI). */
export function brandSvg({ padding = 0 }: { padding?: number } = {}) {
  const s = 32 + padding * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-padding} ${-padding} ${s} ${s}">${padding ? `<rect x="${-padding}" y="${-padding}" width="${s}" height="${s}" fill="#111827"/>` : ""}<rect width="32" height="32" rx="${padding ? 0 : 8}" fill="#111827"/><path d="M8 22 14.5 9h3L24 22h-3.4l-1.3-2.9h-6.6L11.4 22H8Zm5.9-5.8h4.2L16 11.6l-2.1 4.6Z" fill="#ffffff"/><circle cx="24" cy="9" r="2.4" fill="#f97316"/></svg>`;
}
