import { z } from "zod";

const CacheEntrySchema = z.object({
  expiresAt: z.number(),
  payload: z.unknown(),
});
const SearchResultSchema = z.array(
  z.object({
    schemeCode: z.number(),
    schemeName: z.string(),
  }),
);
const NavResponseSchema = z.object({
  meta: z.object({ scheme_code: z.number(), scheme_name: z.string() }),
  data: z.array(
    z.object({
      date: z.string(),
      nav: z.string().transform(Number),
    }),
  ),
});

export type SchemeSearchResult = z.infer<typeof SearchResultSchema>;
export type FundNavResponse = z.infer<typeof NavResponseSchema>;
export type ServiceResult<T> =
  | { data: T; error: null }
  | { data: null; error: string };

const CACHE_TTL = 24 * 60 * 60 * 1000;

function readCache<T>(key: string, schema: z.ZodType<T>): T | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    const parsed = CacheEntrySchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.expiresAt < Date.now()) {
      localStorage.removeItem(key);
      return null;
    }
    const result = schema.safeParse(parsed.data.payload);
    return result.success ? result.data : null;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

function writeCache(key: string, payload: unknown): void {
  localStorage.setItem(
    key,
    JSON.stringify({ expiresAt: Date.now() + CACHE_TTL, payload }),
  );
}

async function request<T>(
  url: string,
  cacheKey: string,
  schema: z.ZodType<T>,
): Promise<ServiceResult<T>> {
  try {
    const cached = readCache(cacheKey, schema);
    if (cached) return { data: cached, error: null };
    const response = await fetch(url);
    if (!response.ok) {
      return { data: null, error: `Market data service returned ${response.status}.` };
    }
    const payload: unknown = await response.json();
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      return { data: null, error: "Market data response did not match the expected format." };
    }
    writeCache(cacheKey, payload);
    return { data: parsed.data, error: null };
  } catch (error) {
    return {
      data: null,
      error:
        error instanceof Error
          ? `Could not load market data: ${error.message}`
          : "Could not load market data.",
    };
  }
}

export function searchSchemes(query: string): Promise<ServiceResult<SchemeSearchResult>> {
  const normalized = query.trim();
  if (!normalized) {
    return Promise.resolve({ data: null, error: "Enter a fund name to search." });
  }
  const encoded = encodeURIComponent(normalized);
  return request(
    `https://api.mfapi.in/mf/search?q=${encoded}`,
    `investwise:mf-search:${normalized.toLowerCase()}`,
    SearchResultSchema,
  );
}

export function getNavHistory(
  schemeCode: string,
): Promise<ServiceResult<FundNavResponse>> {
  if (!/^\d+$/.test(schemeCode)) {
    return Promise.resolve({ data: null, error: "Scheme code must contain only digits." });
  }
  return request(
    `https://api.mfapi.in/mf/${schemeCode}`,
    `investwise:mf-nav:${schemeCode}`,
    NavResponseSchema,
  );
}
