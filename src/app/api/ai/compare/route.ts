import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { loadCompanyStats } from "@/lib/statsLoader";
import { THESIS, companyFactsString, fieldSnapshotString, getFieldSnapshot } from "@/lib/thesis";

export async function POST(request: NextRequest) {
  const { a, b } = await request.json();
  if (!a || !b) {
    return NextResponse.json({ error: "a and b company slugs required" }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "GEMINI_API_KEY not set" }, { status: 500 });
  }

  const [statsA, statsB, fieldsA, fieldsB] = await Promise.all([
    loadCompanyStats(a),
    loadCompanyStats(b),
    getFieldSnapshot(a),
    getFieldSnapshot(b),
  ]);

  if (!statsA || !statsB) {
    return NextResponse.json({ error: "One or both companies not found" }, { status: 404 });
  }

  // LLMs (especially small/fast models) exhibit strong positional bias in
  // head-to-head comparisons — the same data gets spun to favor whichever
  // side is listed first. Sort the prompt order by canonical name (independent
  // of which slot the user assigned in the UI) so the same pair of companies
  // always produces an identical prompt regardless of left/right selection.
  const [first, second] = [
    { stats: statsA, fields: fieldsA },
    { stats: statsB, fields: fieldsB },
  ].sort((x, y) => x.stats.canonical_name.localeCompare(y.stats.canonical_name));

  const prompt = `You are an energy sector investment analyst. Compare two companies on investability based on the thesis and data below.

THESIS:
${THESIS}

The two companies are listed below in alphabetical order only — this ordering
is arbitrary and carries no significance. Do not favor either company because
of its position in this prompt; base your verdict solely on the data given.

COMPANY — ${first.stats.canonical_name}:
${companyFactsString(first.stats)}
${first.fields.length > 0 ? `\n${fieldSnapshotString(first.fields)}` : ""}

COMPANY — ${second.stats.canonical_name}:
${companyFactsString(second.stats)}
${second.fields.length > 0 ? `\n${fieldSnapshotString(second.fields)}` : ""}

Return ONLY valid JSON (no markdown, no code fences) in exactly this structure:
{
  "winner": "<exact company canonical name>",
  "confidence": "low|moderate|high",
  "thesis": "<one sentence under 30 words explaining why the winner is better positioned>",
  "reasons": [
    { "label": "<2-4 word label>", "text": "<one sentence under 25 words>" },
    { "label": "<2-4 word label>", "text": "<one sentence under 25 words>" },
    { "label": "<2-4 word label>", "text": "<one sentence under 25 words>" }
  ]
}`;

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: "gemini-3.1-flash-lite" });

  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    // Extract JSON — model may wrap in markdown fences despite instructions
    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}");
    if (jsonStart === -1 || jsonEnd === -1) {
      return NextResponse.json({ error: "Model returned invalid JSON" }, { status: 502 });
    }
    const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1));
    return NextResponse.json(parsed);
  } catch (err) {
    console.error("[/api/ai/compare]", err);
    return NextResponse.json({ error: "Failed to generate comparison" }, { status: 502 });
  }
}
