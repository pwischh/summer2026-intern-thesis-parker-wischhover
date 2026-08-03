import { NextResponse } from "next/server";
import { loadCompanySensitivity } from "@/lib/statsLoader";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ company: string }> }
) {
  const { company } = await params;
  try {
    const monthly_series = await loadCompanySensitivity(company);
    if (monthly_series === null) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }
    return NextResponse.json({ monthly_series });
  } catch (err) {
    console.error("[/api/stats/sensitivity]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
