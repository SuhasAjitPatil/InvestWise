import { SipHoldingSchema, type SipHolding } from "@/types/portfolio";
import { addMonths, parseDate } from "@/lib/finance/dates";

export interface CsvParseResult {
  valid: SipHolding[];
  errors: { row: number; reason: string }[];
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(field.trim());
      field = "";
    } else if (char === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function numericValue(value: string | undefined, defaultValue = 0): number {
  if (value === undefined || value.trim() === "") return defaultValue;
  const parsed = Number(value.replace(/[₹,\s]/g, ""));
  return parsed;
}

function isoDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    parseDate(trimmed);
    return trimmed;
  }
  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (!match) return undefined;
  const [, day, month, year] = match;
  const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  parseDate(date);
  return date;
}

function firstValue(
  values: Map<string, string>,
  aliases: string[],
): string | undefined {
  for (const alias of aliases) {
    const value = values.get(alias);
    if (value !== undefined && value !== "") return value;
  }
  return undefined;
}

function categoryValue(value: string | undefined): SipHolding["category"] {
  const normalized = value?.toUpperCase().replace(/[\s-]+/g, "_");
  const categories = [
    "LARGE_CAP",
    "FLEXI_CAP",
    "MID_CAP",
    "SMALL_CAP",
    "ELSS",
    "INDEX",
    "HYBRID",
    "DEBT",
    "OTHER",
  ] as const;
  return categories.find((category) => category === normalized) ?? "OTHER";
}

export function parseBrokerCsv(text: string): CsvParseResult {
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    return {
      valid: [],
      errors: [{ row: 1, reason: "CSV needs a header row and at least one holding." }],
    };
  }
  const headers = rows[0].map(normalizeHeader);
  const valid: SipHolding[] = [];
  const errors: CsvParseResult["errors"] = [];

  for (let index = 1; index < rows.length; index += 1) {
    const rowNumber = index + 1;
    try {
      const values = new Map(
        headers.map((header, cellIndex) => [header, rows[index][cellIndex] ?? ""]),
      );
      const schemeName = firstValue(values, ["scheme_name", "fund"]);
      const amc = firstValue(values, ["amc"]) ?? "Unknown AMC";
      const startDate = isoDate(firstValue(values, ["start_date"]));
      const investedAmount = numericValue(
        firstValue(values, ["invested_amount", "invested"]),
        Number.NaN,
      );
      const currentValue = numericValue(
        firstValue(values, ["current_value"]),
        Number.NaN,
      );
      const monthlySipAmount = numericValue(
        firstValue(values, ["sip_amount", "monthly_sip"]),
      );
      if (!startDate) throw new Error("Start date is missing or invalid.");
      const endDate = new Date().toISOString().slice(0, 10);
      const months = Math.max(
        1,
        Math.floor(
          (new Date(`${endDate}T00:00:00Z`).getTime() -
            new Date(`${startDate}T00:00:00Z`).getTime()) /
            (30.4375 * 86_400_000),
        ) + 1,
      );
      const trancheAmount =
        Number.isFinite(investedAmount) && investedAmount > 0
          ? investedAmount / months
          : monthlySipAmount;
      const cashFlows = Array.from({ length: months }, (_, month) => ({
        date: addMonths(startDate, month),
        amount: -trancheAmount,
      }));
      const parsed = SipHoldingSchema.safeParse({
        id: `csv-${rowNumber}-${crypto.randomUUID()}`,
        schemeCode: firstValue(values, ["scheme_code"]),
        schemeName,
        amc,
        category: categoryValue(firstValue(values, ["category"])),
        planType:
          firstValue(values, ["plan", "plan_type"])?.toUpperCase() === "REGULAR"
            ? "REGULAR"
            : "DIRECT",
        monthlySipAmount,
        startDate,
        investedAmount,
        currentValue,
        units: numericValue(firstValue(values, ["units"])),
        cashFlowBasis: "ESTIMATED_MONTHLY",
        dataSource: "CSV_IMPORT",
        cashFlows,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues.map((issue) => issue.message).join("; "));
      }
      valid.push(parsed.data);
    } catch (error) {
      errors.push({
        row: rowNumber,
        reason: error instanceof Error ? error.message : "Could not read this row.",
      });
    }
  }
  return { valid, errors };
}
