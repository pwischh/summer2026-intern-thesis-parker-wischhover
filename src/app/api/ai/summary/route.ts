import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { loadCompanyStats } from "@/lib/statsLoader";
import { THESIS, companyFactsString, fieldSnapshotString, getFieldSnapshot } from "@/lib/thesis";

export async function POST(request: NextRequest) {
  const { company } = await request.json();
  if (!company) {
    return NextResponse.json({ error: "company required" }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "GEMINI_API_KEY not set" }, { status: 500 });
  }

  const [stats, fields] = await Promise.all([
    loadCompanyStats(company),
    getFieldSnapshot(company),
  ]);

  if (!stats) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  const facts = companyFactsString(stats);
  const fieldSection = fieldSnapshotString(fields);

  const prompt = `You are an energy sector investment analyst. 
  Your task is to summarize one company's position in the energy market based on 
  the following data. Use the attached thesis as a guide for the summary but 
  don't draw conclusions.

THESIS: ${THESIS}

COMPANY DATA: ${facts}

${fieldSection ? `FIELD-LEVEL DATA:\n${fieldSection}\n` : ""}
Write a CONCISE, 2-sentence investability assessment grounded in the thesis. Cite specific numbers from the data. Be direct and analytical — no hedging, no generic commentary. Plain text only, no markdown.`;

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: "gemini-3.1-flash-lite" });

  const result = await model.generateContentStream(prompt);

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of result.stream) {
          const text = chunk.text();
          if (text) controller.enqueue(new TextEncoder().encode(text));
        }
      } finally {
        controller.close();
      }
    },
  });

  return new NextResponse(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
