import type {
  NextActionCard,
  PortfolioDiagnosticSummary,
  SipHolding,
} from "@/types/portfolio";

export interface ProjectionPoint {
  month: number;
  label: string;
  current: number;
  simulated: number;
}

function monthlyRate(annualPct: number): number {
  return (1 + annualPct / 100) ** (1 / 12) - 1;
}

export function projectPortfolio(
  holdings: SipHolding[],
  summary: PortfolioDiagnosticSummary,
  actions: NextActionCard[],
  includeSelectedScenarios = true,
): ProjectionPoint[] {
  const selectedScenarios = actions.filter(
    (action) => includeSelectedScenarios && action.scenarioSelected,
  );
  const stepUpIds = new Set(
    selectedScenarios
      .filter((action) => action.actionType === "MODEL_SIP_STEP_UP")
      .map((action) => action.holdingId),
  );
  const baseAnnualPct = summary.portfolioXirr ?? 11;
  let current = summary.totalCurrentValue;
  let simulated = summary.totalCurrentValue;
  let currentSip = summary.totalMonthlySip;
  let simulatedSip = summary.totalMonthlySip;
  const points: ProjectionPoint[] = [
    { month: 0, label: "Now", current, simulated },
  ];

  for (let month = 1; month <= 120; month += 1) {
    if (month > 1 && (month - 1) % 12 === 0) {
      currentSip = summary.totalMonthlySip;
      simulatedSip = holdings.reduce((sum, holding) => {
        const steppedUp = stepUpIds.has(holding.id);
        const year = Math.floor((month - 1) / 12);
        const contribution = holding.sipCloseDate ? 0 : holding.monthlySipAmount;
        return sum + (steppedUp ? contribution * 1.1 ** year : contribution);
      }, 0);
    }
    current =
      current * (1 + monthlyRate(baseAnnualPct)) + currentSip;
    simulated =
      simulated * (1 + monthlyRate(baseAnnualPct)) +
      simulatedSip;
    if (month % 12 === 0) {
      points.push({
        month,
        label: `${month / 12}Y`,
        current,
        simulated,
      });
    }
  }
  return points;
}
