import { NextRequest, NextResponse } from "next/server";
import { searchOperators } from "@/lib/companyLoader";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  try {
    const result = await searchOperators(q);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/operators]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
