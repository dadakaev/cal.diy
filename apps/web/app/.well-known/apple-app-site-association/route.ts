import { NextResponse } from "next/server";
export function GET() {
  return NextResponse.json(
    {
      applinks: {
        details: [{ appIDs: ["Z4V28MHBAJ.com.fixmit.studio"], components: [{ "/": "/register/verify" }] }],
      },
    },
    { headers: { "Cache-Control": "public, max-age=3600" } }
  );
}
