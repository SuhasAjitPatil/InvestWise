import { z } from "zod";
import type { FundCategory } from "@/types/portfolio";

export interface AmfiScheme {
  schemeCode: number;
  schemeName: string;
  amc: string;
  plan: string;
  option: string;
  category: FundCategory;
  nav: number;
  navDate: string;
}

export interface AmfiCatalog {
  fundHouses: string[];
  schemes?: AmfiScheme[];
}

export const AmfiSchemeSchema = z.object({
  schemeCode: z.number().int().positive(),
  schemeName: z.string().min(2),
  amc: z.string().min(2),
  plan: z.string(),
  option: z.string(),
  category: z.enum([
    "LARGE_CAP",
    "FLEXI_CAP",
    "MID_CAP",
    "SMALL_CAP",
    "ELSS",
    "INDEX",
    "HYBRID",
    "DEBT",
    "OTHER",
  ]),
  nav: z.number().nonnegative(),
  navDate: z.string(),
});

export const AmfiCatalogSchema = z.object({
  fundHouses: z.array(z.string()),
  schemes: z.array(AmfiSchemeSchema).optional(),
  asOfDate: z.string(),
});

const CatalogErrorSchema = z.object({ error: z.string() });

export type CatalogResult<T> =
  | { data: T; error: null }
  | { data: null; error: string };

async function requestCatalog(
  url: string,
): Promise<CatalogResult<z.infer<typeof AmfiCatalogSchema>>> {
  try {
    const response = await fetch(url);
    const payload: unknown = await response.json();
    if (!response.ok) {
      const error = CatalogErrorSchema.safeParse(payload);
      return {
        data: null,
        error: error.success
          ? error.data.error
          : `AMFI fund catalog returned ${response.status}.`,
      };
    }
    const parsed = AmfiCatalogSchema.safeParse(payload);
    if (!parsed.success) {
      return { data: null, error: "AMFI fund catalog response was not valid." };
    }
    return { data: parsed.data, error: null };
  } catch (error) {
    return {
      data: null,
      error:
        error instanceof Error
          ? `Could not load the AMFI fund catalog: ${error.message}`
          : "Could not load the AMFI fund catalog.",
    };
  }
}

export async function fetchAmfiFundHouses(): Promise<CatalogResult<string[]>> {
  const result = await requestCatalog("/api/mf/catalog");
  return result.data
    ? { data: result.data.fundHouses, error: null }
    : { data: null, error: result.error };
}

export async function fetchAmfiSchemes(
  fundHouse: string,
): Promise<CatalogResult<AmfiScheme[]>> {
  const result = await requestCatalog(
    `/api/mf/catalog?amc=${encodeURIComponent(fundHouse)}`,
  );
  return result.data
    ? { data: result.data.schemes ?? [], error: null }
    : { data: null, error: result.error };
}

function categoryFromSection(section: string): FundCategory {
  const normalized = section.toLowerCase();
  if (normalized.includes("large cap")) return "LARGE_CAP";
  if (normalized.includes("flexi cap") || normalized.includes("multi cap")) {
    return "FLEXI_CAP";
  }
  if (normalized.includes("mid cap")) return "MID_CAP";
  if (normalized.includes("small cap")) return "SMALL_CAP";
  if (normalized.includes("elss") || normalized.includes("tax saver")) {
    return "ELSS";
  }
  if (normalized.includes("index")) return "INDEX";
  if (normalized.includes("hybrid") || normalized.includes("balanced")) {
    return "HYBRID";
  }
  if (
    normalized.includes("debt") ||
    normalized.includes("liquid") ||
    normalized.includes("money market")
  ) {
    return "DEBT";
  }
  return "OTHER";
}

export function parseAmfiNavReport(text: string): AmfiScheme[] {
  const schemes: AmfiScheme[] = [];
  let currentAmc = "";
  let currentSection = "";

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (!line.includes(";")) {
      if (/mutual fund$/i.test(line)) {
        currentAmc = line;
      } else if (/schemes?\s*\(/i.test(line)) {
        currentSection = line;
      }
      continue;
    }

    const fields = line.split(";").map((field) => field.trim());
    if (!/^\d+$/.test(fields[0] ?? "") || fields.length < 8 || !currentAmc) {
      continue;
    }
    const nav = Number(fields[6]);
    const schemeCode = Number(fields[0]);
    const schemeName = fields[3];
    if (
      !Number.isInteger(schemeCode) ||
      schemeName.length < 2 ||
      !Number.isFinite(nav) ||
      nav < 0
    ) {
      continue;
    }
    schemes.push({
      schemeCode,
      schemeName,
      amc: currentAmc,
      plan: fields[4] || "Plan not specified",
      option: fields[5] || "Option not specified",
      category: categoryFromSection(currentSection),
      nav,
      navDate: fields[7],
    });
  }

  return schemes;
}

export function filterAmfiSchemesByFundHouse(
  schemes: AmfiScheme[],
  fundHouse: string,
): AmfiScheme[] {
  const normalized = fundHouse.trim().toLocaleLowerCase("en-IN");
  return schemes
    .filter((scheme) => scheme.amc.toLocaleLowerCase("en-IN") === normalized)
    .sort((a, b) => {
      const byName = a.schemeName.localeCompare(b.schemeName);
      if (byName !== 0) return byName;
      const byPlan = a.plan.localeCompare(b.plan);
      return byPlan !== 0 ? byPlan : a.option.localeCompare(b.option);
    });
}

export function latestAmfiNavDate(schemes: AmfiScheme[]): string {
  const monthNumbers: Record<string, number> = {
    jan: 0,
    feb: 1,
    mar: 2,
    apr: 3,
    may: 4,
    jun: 5,
    jul: 6,
    aug: 7,
    sep: 8,
    oct: 9,
    nov: 10,
    dec: 11,
  };
  const datedSchemes = schemes.flatMap((scheme) => {
    const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(scheme.navDate);
    if (!match) return [];
    const month = monthNumbers[match[2].toLowerCase()];
    if (month === undefined) return [];
    const date = Date.UTC(Number(match[3]), month, Number(match[1]));
    const parsed = new Date(date);
    if (
      parsed.getUTCFullYear() !== Number(match[3]) ||
      parsed.getUTCMonth() !== month ||
      parsed.getUTCDate() !== Number(match[1])
    ) {
      return [];
    }
    return [{ date, value: scheme.navDate }];
  });
  return datedSchemes.sort((a, b) => b.date - a.date)[0]?.value ?? "";
}
