import prisma from "@calcom/prisma";
import { NextResponse } from "next/server";
export async function GET(_request: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  if (!/^[a-f0-9-]{36}\.png$/.test(asset)) return new NextResponse(null, { status: 404 });
  const image = await prisma.studioPageAsset.findUnique({
    where: { id: asset.slice(0, -4) },
    select: { data: true },
  });
  if (!image) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(Buffer.from(image.data, "base64")), {
    headers: {
      "Content-Type": "image/png",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
