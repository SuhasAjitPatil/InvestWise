import { z } from "zod";

export type PlanType = "DIRECT" | "REGULAR";
export type FundCategory =
  | "LARGE_CAP"
  | "FLEXI_CAP"
  | "MID_CAP"
  | "SMALL_CAP"
  | "ELSS"
  | "INDEX"
  | "HYBRID"
  | "DEBT"
  | "OTHER";

export interface CashFlow {
  date: string;
  amount: number;
  kind?: "SIP" | "LUMP_SUM";
  navDate?: string;
  nav?: number;
  units?: number;
}

export interface StockHolding {
  isin: string;
  stockName: string;
  weightPct: number;
}

export interface SipHolding {
  id: string;
  schemeCode?: string;
  schemeName: string;
  amc: string;
  category: FundCategory;
  planType: PlanType;
  monthlySipAmount: number;
  startDate: string;
  sipCloseDate?: string;
  investedAmount: number;
  currentValue: number;
  units?: number;
  valuationAsOfDate?: string;
  cashFlowBasis?: "ACTUAL_TRANSACTIONS" | "ESTIMATED_MONTHLY";
  dataSource?: "SAMPLE" | "CSV_IMPORT" | "MANUAL_ENTRY";
  expenseRatio?: number;
  benchmarkName?: string;
  benchmarkXirr?: number | null;
  categoryMedianXirr?: number | null;
  exitLoadMonths?: number;
  exitLoadPercent?: number;
  cashFlows: CashFlow[];
  topHoldings?: StockHolding[];
}

export type FlagCode =
  | "REGULAR_PLAN_DRAG"
  | "PERSISTENT_UNDERPERFORMER"
  | "HIGH_CATEGORY_OVERLAP"
  | "STRONG_OUTPERFORMER"
  | "OVER_DIVERSIFIED_PORTFOLIO";
export type Severity = "HIGH" | "MEDIUM" | "OPPORTUNITY" | "HEALTHY";

export interface DiagnosticFlag {
  code: FlagCode;
  severity: Severity;
  metrics: Record<string, number | string>;
}

export interface DiagnosticResult {
  holdingId: string;
  schemeName: string;
  computedXirr: number | null;
  tenureMonths: number;
  alphaVsBenchmark: number | null;
  annualExpenseDragInr: number;
  tenYearCompoundedDragInr: number;
  exitLoadFreeUnitsPct: number | null;
  ltcgEligibleUnitsPct: number;
  earliestPenaltyFreeDate: string | null;
  flags: DiagnosticFlag[];
}

export type ActionType =
  | "MODEL_SIP_STEP_UP"
  | "REVIEW_PLAN_COST"
  | "REVIEW_BENCHMARK_GAP"
  | "REVIEW_OVERLAP"
  | "REVIEW_FUND_COUNT";

export interface NextActionCard {
  id: string;
  holdingId?: string;
  relatedHoldingIds?: string[];
  actionType: ActionType;
  priorityScore: number;
  headline: string;
  whyItMatters: string;
  estimatedAnnualImpactInr: number;
  stepByStepChecklist: string[];
  taxAndExitLoadNote: string;
  completed?: boolean;
  scenarioSelected?: boolean;
}

export interface OverlapPair {
  holdingAId: string;
  holdingBId: string;
  schemeA: string;
  schemeB: string;
  overlapPct: number;
  sharedStocksCount: number;
  isHighOverlap: boolean;
}

export interface PortfolioDiagnosticSummary {
  totalInvested: number;
  totalCurrentValue: number;
  totalMonthlySip: number;
  portfolioXirr: number | null;
  blendedBenchmarkXirr: number | null;
  estimatedAnnualFeeDragInr: number;
  estimatedTenYearDragInr: number;
  fundCount: number;
  regularPlanCount: number;
  holdings: DiagnosticResult[];
  overlapPairs: OverlapPair[];
  actions: NextActionCard[];
}

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Enter a valid calendar date.");

export const CashFlowSchema = z.object({
  date: IsoDateSchema,
  amount: z.number().finite(),
  kind: z.enum(["SIP", "LUMP_SUM"]).optional(),
  navDate: IsoDateSchema.optional(),
  nav: z.number().positive().optional(),
  units: z.number().positive().optional(),
});

export const SipHoldingSchema = z.object({
  id: z.string().min(1),
  schemeCode: z.string().optional(),
  schemeName: z.string().min(2),
  amc: z.string().min(1),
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
  planType: z.enum(["DIRECT", "REGULAR"]),
  monthlySipAmount: z.number().nonnegative(),
  startDate: IsoDateSchema,
  sipCloseDate: IsoDateSchema.optional(),
  investedAmount: z.number().nonnegative(),
  currentValue: z.number().nonnegative(),
  units: z.number().nonnegative().optional(),
  valuationAsOfDate: IsoDateSchema.optional(),
  cashFlowBasis: z.enum(["ACTUAL_TRANSACTIONS", "ESTIMATED_MONTHLY"]).optional(),
  dataSource: z.enum(["SAMPLE", "CSV_IMPORT", "MANUAL_ENTRY"]).optional(),
  expenseRatio: z.number().min(0).max(5).optional(),
  benchmarkName: z.string().optional(),
  benchmarkXirr: z.number().nullable().optional(),
  categoryMedianXirr: z.number().nullable().optional(),
  exitLoadMonths: z.number().int().min(0).max(60).optional(),
  exitLoadPercent: z.number().min(0).max(10).optional(),
  cashFlows: z.array(CashFlowSchema),
  topHoldings: z
    .array(
      z.object({
        isin: z.string(),
        stockName: z.string(),
        weightPct: z.number().min(0).max(100),
      }),
    )
    .optional(),
});

export const PortfolioSchema = z.array(SipHoldingSchema);

const OptionalAmountSchema = (minimum: number, maximum?: number) =>
  z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.coerce.number().finite().min(minimum).max(maximum ?? Number.MAX_VALUE).optional(),
  );

export const ManualHoldingSchema = z.object({
  schemeName: z.string().trim().min(2, "Enter a fund name."),
  amc: z.string().trim().min(1, "Enter the fund house."),
  schemeCode: z.string().regex(/^\d+$/).optional(),
  category: SipHoldingSchema.shape.category,
  planType: SipHoldingSchema.shape.planType,
  monthlySipAmount: z.coerce.number().finite().positive(),
  startDate: IsoDateSchema,
  sipCloseDate: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    IsoDateSchema.optional(),
  ),
  investedAmount: OptionalAmountSchema(0),
  currentValue: OptionalAmountSchema(0),
  units: OptionalAmountSchema(0),
  expenseRatio: OptionalAmountSchema(0, 5),
  benchmarkName: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().optional(),
  ),
  exitLoadMonths: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.coerce.number().int().min(0).max(60).optional(),
  ),
  exitLoadPercent: OptionalAmountSchema(0, 10),
}).superRefine((holding, context) => {
  if (!holding.sipCloseDate) return;
  if (holding.sipCloseDate < holding.startDate) {
    context.addIssue({
      code: "custom",
      message: "SIP close date must be on or after the start date.",
      path: ["sipCloseDate"],
    });
  }
  if (holding.sipCloseDate > new Date().toISOString().slice(0, 10)) {
    context.addIssue({
      code: "custom",
      message: "SIP close date cannot be in the future.",
      path: ["sipCloseDate"],
    });
  }
});
