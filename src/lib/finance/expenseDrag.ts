import type { SipHolding } from "@/types/portfolio";

const DIRECT_TER_BY_CATEGORY: Record<SipHolding["category"], number> = {
  LARGE_CAP: 0.2,
  FLEXI_CAP: 0.45,
  MID_CAP: 0.55,
  SMALL_CAP: 0.65,
  ELSS: 0.55,
  INDEX: 0.15,
  HYBRID: 0.5,
  DEBT: 0.2,
  OTHER: 0.45,
};

function futureValue(
  corpus: number,
  monthlySip: number,
  annualReturnPct: number,
  months: number,
): number {
  const monthlyRate = (1 + annualReturnPct / 100) ** (1 / 12) - 1;
  let value = corpus;
  for (let month = 0; month < months; month += 1) {
    value = value * (1 + monthlyRate) + monthlySip;
  }
  return value;
}

export function estimateExpenseDrag(holding: SipHolding): {
  annualExpenseDragInr: number;
  tenYearCompoundedDragInr: number;
  spreadPct: number;
} {
  if (holding.planType !== "REGULAR") {
    return {
      annualExpenseDragInr: 0,
      tenYearCompoundedDragInr: 0,
      spreadPct: 0,
    };
  }

  const spreadPct =
    holding.expenseRatio === undefined
      ? 0.9
      : Math.max(
          0,
          holding.expenseRatio - DIRECT_TER_BY_CATEGORY[holding.category],
        );
  const annualExpenseDragInr = holding.currentValue * (spreadPct / 100);
  const projectedMonthlySip = holding.sipCloseDate ? 0 : holding.monthlySipAmount;
  const tenYearCompoundedDragInr = Math.max(
    0,
    futureValue(holding.currentValue, projectedMonthlySip, 12, 120) -
      futureValue(
        holding.currentValue,
        projectedMonthlySip,
        12 - spreadPct,
        120,
      ),
  );

  return { annualExpenseDragInr, tenYearCompoundedDragInr, spreadPct };
}
