import { NextResponse } from "next/server";
import { getCompanyList } from "@/lib/companyLoader";

export async function GET() {
  try {
    const result = await getCompanyList();
    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/companies]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
