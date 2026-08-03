export interface Company {
  canonical_name: string;
  slug: string;
  ticker: string | null;
  is_major: boolean;
}

export interface CompanyListResponse {
  majors: Company[];
  others: Company[];
}

export interface OperatorSearchResponse {
  results: string[];
  total: number;
}
