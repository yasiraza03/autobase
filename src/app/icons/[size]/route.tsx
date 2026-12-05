import { ImageResponse } from "next/og";
import { brandSvg } from "@/lib/brand-icon";

const SIZES = new Set([180, 192, 512]);

/** PNG app icons for the web manifest and iOS. `?maskable=1` adds the safe-zone padding Android expects. */
export async function GET(req: Request, rc: RouteContext<"/icons/[size]">) {
  const size = Number((await rc.params).size.replace(/\.png$/, ""));
  if (!SIZES.has(size)) return new Response("Not found", { status: 404 });
  const maskable = new URL(req.url).searchParams.get("maskable") === "1";
  const src = `data:image/svg+xml;base64,${Buffer.from(brandSvg({ padding: maskable ? 6 : 0 })).toString("base64")}`;
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} width={size} height={size} alt="" />,
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}
