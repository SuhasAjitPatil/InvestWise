import { z } from "zod";
import {
  PortfolioSchema,
  type SipHolding,
} from "@/types/portfolio";

const ACTIONS_KEY = "investwise:completed-actions";
const SCENARIOS_KEY = "investwise:selected-scenarios";
const PORTFOLIO_KEY = "investwise:portfolio";
const SOURCE_KEY = "investwise:portfolio-source";
const CompletedActionIdsSchema = z.array(z.string());
const PortfolioSourceSchema = z.enum(["demo", "custom"]);

export function savePortfolio(
  holdings: SipHolding[],
): void {
  const parsed = PortfolioSchema.safeParse(holdings);
  if (!parsed.success) {
    throw new Error(
      `Portfolio validation failed: ${parsed.error.issues
        .map((issue) => issue.message)
        .join("; ")}`,
    );
  }
  localStorage.setItem(PORTFOLIO_KEY, JSON.stringify(parsed.data));
  localStorage.setItem(SOURCE_KEY, "custom");
}

export function removeSampleHoldings(holdings: SipHolding[]): SipHolding[] {
  return holdings.filter((holding) => holding.dataSource !== "SAMPLE");
}

export function readPortfolio(): SipHolding[] | null {
  const raw = localStorage.getItem(PORTFOLIO_KEY);
  if (!raw) return null;
  const decoded: unknown = JSON.parse(raw);
  const parsed = PortfolioSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new Error(
      `Saved portfolio is invalid: ${parsed.error.issues
        .map((issue) => issue.message)
        .join("; ")}`,
    );
  }
  return parsed.data;
}

export function readPortfolioSource(): z.infer<typeof PortfolioSourceSchema> {
  const source = localStorage.getItem(SOURCE_KEY);
  if (source === null) return "custom";
  const parsed = PortfolioSourceSchema.safeParse(source);
  if (!parsed.success) throw new Error("Saved portfolio source is invalid.");
  return parsed.data;
}

export function readCompletedActions(): string[] {
  const raw = localStorage.getItem(ACTIONS_KEY);
  if (!raw) return [];
  const parsed = CompletedActionIdsSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error("Saved action state is invalid.");
  return parsed.data;
}

export function saveCompletedActions(ids: string[]): void {
  localStorage.setItem(ACTIONS_KEY, JSON.stringify(ids));
}

export function readSelectedScenarios(): string[] {
  const raw = localStorage.getItem(SCENARIOS_KEY);
  if (!raw) return [];
  const parsed = CompletedActionIdsSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error("Saved simulation state is invalid.");
  return parsed.data;
}

export function saveSelectedScenarios(ids: string[]): void {
  localStorage.setItem(SCENARIOS_KEY, JSON.stringify(ids));
}

export function clearPortfolio(): void {
  localStorage.removeItem(PORTFOLIO_KEY);
  localStorage.removeItem(SOURCE_KEY);
  localStorage.removeItem(ACTIONS_KEY);
  localStorage.removeItem(SCENARIOS_KEY);
}
