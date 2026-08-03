import { NextRequest, NextResponse } from "next/server";
import { loadAssets } from "@/lib/assetLoader";
import type { Filters } from "@/lib/types/Filters";
import { DEFAULT_FILTERS } from "@/lib/types/Filters";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  const companies = searchParams.get("companies")?.split(",").filter(Boolean) ?? [];
  const statuses = (searchParams.get("statuses")?.split(",").filter(Boolean) ?? []) as Filters["statuses"];
  const oecdFilter = (searchParams.get("oecd") ?? "all") as Filters["oecdFilter"];
  const energyTypes = (searchParams.get("energy_types")?.split(",").filter(Boolean) ?? []) as Filters["energyTypes"];
  const sources = (searchParams.get("sources")?.split(",").filter(Boolean) ?? []) as Filters["sources"];

  const filters: Filters = {
    ...DEFAULT_FILTERS,
    companies,
    statuses,
    oecdFilter,
    energyTypes,
    sources,
  };

  try {
    const result = await loadAssets(filters);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/assets]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
