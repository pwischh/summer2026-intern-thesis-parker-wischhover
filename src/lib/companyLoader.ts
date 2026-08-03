import fs from "fs";
import path from "path";
import type { Company, CompanyListResponse, OperatorSearchResponse } from "./types/Company";

const DATA_DIR = path.join(process.cwd(), "data", "cleaned");

let _aliases: Company[] | null = null;
let _operators: string[] | null = null;

function loadAliases(): Company[] {
  if (_aliases) return _aliases;
  const raw = fs.readFileSync(path.join(DATA_DIR, "company_aliases_export.json"), "utf-8");
  _aliases = JSON.parse(raw) as Company[];
  return _aliases;
}

function loadOperators(): string[] {
  if (_operators) return _operators;
  const raw = fs.readFileSync(path.join(DATA_DIR, "operator_index.json"), "utf-8");
  _operators = JSON.parse(raw) as string[];
  return _operators;
}

export function slugToCanonical(slug: string): string | null {
  const aliases = loadAliases();
  return aliases.find((c) => c.slug === slug)?.canonical_name ?? null;
}

export async function getCompanyList(): Promise<CompanyListResponse> {
  const aliases = loadAliases();
  const majors = aliases.filter((c) => c.is_major);
  const others = aliases.filter((c) => !c.is_major).sort((a, b) =>
    a.canonical_name.localeCompare(b.canonical_name)
  );
  return { majors, others };
}

export async function searchOperators(q: string): Promise<OperatorSearchResponse> {
  if (!q.trim()) return { results: [], total: 0 };
  const operators = loadOperators();
  const lower = q.toLowerCase();
  const results = operators
    .filter((op) => op.toLowerCase().includes(lower))
    .slice(0, 20);
  return { results, total: results.length };
}
