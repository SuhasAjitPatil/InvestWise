import type { CashFlow } from "@/types/portfolio";
import { parseDate, todayIso } from "./dates";

const DAY_MS = 86_400_000;

function npv(rate: number, flows: CashFlow[], firstDate: number): number {
  return flows.reduce((sum, flow) => {
    const years = (parseDate(flow.date).getTime() - firstDate) / (DAY_MS * 365);
    return sum + flow.amount / (1 + rate) ** years;
  }, 0);
}

function bisect(
  flows: CashFlow[],
  firstDate: number,
  low: number,
  high: number,
): number | null {
  let lowValue = npv(low, flows, firstDate);
  let highValue = npv(high, flows, firstDate);
  if (!Number.isFinite(lowValue) || !Number.isFinite(highValue)) return null;
  if (lowValue * highValue > 0) return null;

  for (let iteration = 0; iteration < 160; iteration += 1) {
    const middle = (low + high) / 2;
    const middleValue = npv(middle, flows, firstDate);
    if (!Number.isFinite(middleValue)) return null;
    if (Math.abs(middleValue) < 1e-7 || high - low < 1e-10) return middle;
    if (lowValue * middleValue <= 0) {
      high = middle;
      highValue = middleValue;
    } else {
      low = middle;
      lowValue = middleValue;
    }
  }
  return (low + high) / 2;
}

function solveRate(flows: CashFlow[], firstDate: number): number | null {
  let rate = 0.1;
  for (let iteration = 0; iteration < 100; iteration += 1) {
    const value = npv(rate, flows, firstDate);
    if (!Number.isFinite(value)) break;
    if (Math.abs(value) < 1e-7) return rate;

    const derivative = flows.reduce((sum, flow) => {
      const years =
        (parseDate(flow.date).getTime() - firstDate) / (DAY_MS * 365);
      return sum - (years * flow.amount) / (1 + rate) ** (years + 1);
    }, 0);
    if (!Number.isFinite(derivative) || Math.abs(derivative) < 1e-10) break;

    const next = rate - value / derivative;
    if (!Number.isFinite(next) || next <= -0.9999 || next > 100) break;
    if (Math.abs(next - rate) < 1e-10) return next;
    rate = next;
  }

  return bisect(flows, firstDate, -0.9999, 100);
}

export function calculateXirr(
  cashFlows: CashFlow[],
  currentValue: number,
  asOfDate = todayIso(),
): number | null {
  if (!Number.isFinite(currentValue) || currentValue < 0 || cashFlows.length === 0) {
    return null;
  }

  const flows = cashFlows.map((flow) => ({ ...flow }));
  const lastFlow = flows.at(-1);
  if (
    !lastFlow ||
    lastFlow.date !== asOfDate ||
    lastFlow.amount <= 0
  ) {
    flows.push({ date: asOfDate, amount: currentValue });
  }
  const negative = flows.some((flow) => flow.amount < 0);
  const positive = flows.some((flow) => flow.amount > 0);
  if (!negative || !positive) return null;

  const sorted = flows.sort(
    (a, b) => parseDate(a.date).getTime() - parseDate(b.date).getTime(),
  );
  const firstDate = parseDate(sorted[0].date).getTime();
  const lastDate = parseDate(sorted.at(-1)!.date).getTime();
  if ((lastDate - firstDate) / DAY_MS < 30) return null;

  const rate = solveRate(sorted, firstDate);
  if (rate === null || !Number.isFinite(rate)) return null;
  const percent = rate * 100;
  return Number.isFinite(percent) ? percent : null;
}
