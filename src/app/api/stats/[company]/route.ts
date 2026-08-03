import { NextResponse } from "next/server";
import { loadCompanyStats } from "@/lib/statsLoader";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ company: string }> }
) {
  const { company } = await params;
  try {
    const stats = await loadCompanyStats(company);
    if (!stats) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }
    return NextResponse.json(stats);
  } catch (err) {
    console.error("[/api/stats]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
