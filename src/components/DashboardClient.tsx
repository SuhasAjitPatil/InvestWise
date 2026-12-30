"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  FileUp,
  Leaf,
  Pencil,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getNavHistory } from "@/lib/services/mfapi";
import type { FundNavResponse } from "@/lib/services/mfapi";
import { buildPortfolioDiagnostic, listActiveFlags } from "@/lib/finance/ruleEngine";
import { buildPortfolioInsights } from "@/lib/finance/portfolioInsights";
import { projectPortfolio } from "@/lib/finance/projection";
import { addLumpSumToHolding } from "@/lib/finance/sipTransactions";
import {
  buildMonthlySipPerformance,
  buildSipTransactionPerformance,
  type MonthlySipPerformancePoint,
  type SipNavSnapshot,
  type SipTransactionPerformancePoint,
} from "@/lib/finance/monthlySipPerformance";
import HoldingEditor from "@/components/HoldingEditor";
import {
  clearPortfolio,
  readCompletedActions,
  readPortfolio,
  readPortfolioSource,
  removeSampleHoldings,
  readSelectedScenarios,
  saveCompletedActions,
  savePortfolio,
  saveSelectedScenarios,
} from "@/lib/portfolioStore";
import type { ActionType, FundCategory, NextActionCard, SipHolding } from "@/types/portfolio";

const CATEGORY_LABELS: Record<FundCategory, string> = {
  LARGE_CAP: "Large cap",
  FLEXI_CAP: "Flexi cap",
  MID_CAP: "Mid cap",
  SMALL_CAP: "Small cap",
  ELSS: "ELSS",
  INDEX: "Index",
  HYBRID: "Hybrid",
  DEBT: "Debt",
  OTHER: "Other",
};
const CATEGORY_COLORS = ["#148265", "#2DAB85", "#80C5A3", "#D7A86E", "#71869C", "#BEDDCB", "#A9BCCB"];

function inr(value: number, compact = false): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
    notation: compact ? "compact" : "standard",
  }).format(value);
}

function detailedNumber(value: number | null): string {
  return value === null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value);
}

function unitsNumber(value: number | null | undefined): string {
  return value === null || value === undefined
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
      }).format(value);
}

function dateLabel(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function pct(value: number | null): string {
  return value === null ? "—" : `${value.toFixed(1)}%`;
}

function changeDisplay(invested: number, current: number) {
  const change = current - invested;
  const percent = invested > 0 ? (change / invested) * 100 : null;
  const sign = change > 0 ? "+" : change < 0 ? "−" : "";
  return {
    className: change > 0 ? "positive" : change < 0 ? "negative" : "",
    amount: `${sign}${inr(Math.abs(change))}`,
    percent:
      percent === null
        ? null
        : `${percent > 0 ? "+" : percent < 0 ? "−" : ""}${Math.abs(percent).toFixed(1)}% of invested`,
  };
}

function categoryName(category: FundCategory): string {
  return CATEGORY_LABELS[category];
}

const ACTION_LABELS: Record<ActionType, string> = {
  MODEL_SIP_STEP_UP: "CONTRIBUTION SCENARIO",
  REVIEW_PLAN_COST: "PLAN-COST REVIEW",
  REVIEW_BENCHMARK_GAP: "BENCHMARK REVIEW",
  REVIEW_OVERLAP: "OVERLAP REVIEW",
  REVIEW_FUND_COUNT: "PORTFOLIO REVIEW",
};

type DashboardSection = "overview" | "actions" | "holdings" | "overlap";

function ProjectionPanel({
  holdings,
  summary,
  actions,
  includeScenarios,
  setIncludeScenarios,
}: {
  holdings: SipHolding[];
  summary: ReturnType<typeof buildPortfolioDiagnostic>;
  actions: NextActionCard[];
  includeScenarios: boolean;
  setIncludeScenarios: (value: boolean) => void;
}) {
  const projection = useMemo(
    () => projectPortfolio(holdings, summary, actions, includeScenarios),
    [actions, holdings, includeScenarios, summary],
  );
  const last = projection.at(-1);
  const simulatedDelta = (last?.simulated ?? 0) - (last?.current ?? 0);

  return (
    <section className="panel projection-panel">
      <div className="panel-heading">
        <div>
          <div className="section-kicker">10-YEAR SIMULATOR</div>
          <h2>Small changes, over time</h2>
          <p>Illustrative paths based on selected scenarios and a constant return assumption.</p>
        </div>
        <label className="switch-label">
          <input
            type="checkbox"
            checked={includeScenarios}
            onChange={(event) => setIncludeScenarios(event.target.checked)}
          />
          <span className="switch-track"><span /></span>
          <span>Include selected scenarios</span>
        </label>
      </div>
      <div className="chart-legend">
        <span><i className="legend-dot current-dot" /> Current path</span>
        <span><i className="legend-dot simulated-dot" /> Simulated path</span>
        {includeScenarios && simulatedDelta !== 0 && (
          <b className={simulatedDelta > 0 ? "positive" : "negative"}>
            {simulatedDelta > 0 ? "+" : "−"}{inr(Math.abs(simulatedDelta), true)} illustrative difference at year 10
          </b>
        )}
      </div>
      <div className="projection-chart">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={projection} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="currentFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3B806D" stopOpacity={0.14} />
                <stop offset="100%" stopColor="#3B806D" stopOpacity={0.01} />
              </linearGradient>
              <linearGradient id="simulatedFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#88B596" stopOpacity={0.22} />
                <stop offset="100%" stopColor="#88B596" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#edf0eb" vertical={false} />
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#919b95", fontSize: 11 }} dy={8} />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: "#919b95", fontSize: 11 }} tickFormatter={(value: number) => `₹${Math.round(value / 100000)}L`} width={42} />
            <Tooltip formatter={(value) => [inr(Number(value)), ""]} labelFormatter={(label) => `Year ${label}`} contentStyle={{ border: "1px solid #e8ece8", borderRadius: 12, fontSize: 12 }} />
            <Area type="monotone" dataKey="current" name="Current path" stroke="#347563" strokeWidth={2.2} fill="url(#currentFill)" />
            <Area type="monotone" dataKey="simulated" name="Simulated path" stroke="#82B390" strokeWidth={2.2} strokeDasharray="5 4" fill="url(#simulatedFill)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="chart-note"><CircleHelp size={13} /> Hypothetical illustration only—not a forecast or expected gain. Assumes a constant return; selected scenarios change contributions only. Fee estimates are not modeled here.</div>
    </section>
  );
}

function AllocationPanel({ holdings }: { holdings: SipHolding[] }) {
  const byCategory = new Map<string, number>();
  const byPlan = new Map<string, number>();
  holdings.forEach((holding) => {
    byCategory.set(holding.category, (byCategory.get(holding.category) ?? 0) + holding.currentValue);
    byPlan.set(holding.planType, (byPlan.get(holding.planType) ?? 0) + holding.currentValue);
  });
  const data = [...byCategory.entries()].map(([key, value]) => ({
    name: CATEGORY_LABELS[key as FundCategory],
    value,
  }));
  const total = holdings.reduce((sum, holding) => sum + holding.currentValue, 0) || 1;
  return (
    <section className="panel allocation-panel">
      <div className="panel-heading compact-heading">
        <div><div className="section-kicker">PORTFOLIO MIX</div><h2>Where it&apos;s invested</h2></div>
        <span className="tiny-pill">{holdings.length} funds</span>
      </div>
      <div className="allocation-body">
        <div className="donut-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius={45} outerRadius={67} paddingAngle={3} stroke="none">
                {data.map((entry, index) => <Cell key={entry.name} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />)}
              </Pie>
              <Tooltip formatter={(value) => inr(Number(value))} contentStyle={{ border: "1px solid #e8ece8", borderRadius: 12, fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="donut-center"><b>{holdings.length}</b><span>funds</span></div>
        </div>
        <div className="allocation-legend">
          {data.map((entry, index) => (
            <div className="allocation-legend-row" key={entry.name}>
              <span className="allocation-label"><i style={{ backgroundColor: CATEGORY_COLORS[index % CATEGORY_COLORS.length] }} />{entry.name}</span>
              <b>{Math.round((entry.value / total) * 100)}%</b>
            </div>
          ))}
        </div>
      </div>
      <div className="plan-split">
        <span>Plan mix</span>
        <div className="plan-track">
          <i className="plan-direct" style={{ width: `${((byPlan.get("DIRECT") ?? 0) / total) * 100}%` }} />
          <i className="plan-regular" style={{ width: `${((byPlan.get("REGULAR") ?? 0) / total) * 100}%` }} />
        </div>
        <div className="plan-key"><span><i className="plan-direct-key" />Direct</span><span><i className="plan-regular-key" />Regular</span></div>
      </div>
    </section>
  );
}

function ActionFeed({
  actions,
  onToggleReviewed,
  onToggleScenario,
}: {
  actions: NextActionCard[];
  onToggleReviewed: (action: NextActionCard) => void;
  onToggleScenario: (action: NextActionCard) => void;
}) {
  return (
    <section className="panel action-panel">
      <div className="panel-heading">
        <div><div className="section-kicker">A FEW THINGS TO REVIEW</div><h2>Portfolio review</h2><p>Explainable prompts from supplied information—not instructions or predictions.</p></div>
        <span className="action-count">{actions.filter((action) => !action.completed).length} open</span>
      </div>
      <div className="action-list">
        {actions.length === 0 ? (
          <div className="empty-state"><span className="empty-check"><Check size={18} /></span><b>Nothing needs a nudge right now.</b><span>Your portfolio inputs don&apos;t currently trigger a rule-based prompt.</span></div>
        ) : actions.map((action) => (
          <article className={`action-card ${action.completed ? "action-done" : ""}`} key={action.id}>
            <div className="action-topline"><span className={`action-badge badge-${action.actionType.toLowerCase()}`}>{ACTION_LABELS[action.actionType]}</span></div>
            <div className="action-main">
              <div><h3>{action.headline}</h3><p>{action.whyItMatters}</p></div>
              <div className="action-impact">{action.estimatedAnnualImpactInr > 0 ? <><b>{inr(action.estimatedAnnualImpactInr, true)}</b><small>{action.actionType === "MODEL_SIP_STEP_UP" ? "extra contribution / year" : "estimated cost difference / year"}</small></> : <><b>Review</b><small>no impact estimated</small></>}</div>
            </div>
            <details className="action-details">
              <summary>View checklist <ChevronDown size={14} /></summary>
              <ol>{action.stepByStepChecklist.map((step) => <li key={step}>{step}</li>)}</ol>
              <div className="tax-note"><ShieldCheck size={14} />{action.taxAndExitLoadNote}</div>
            </details>
            <div className="action-controls">
              <button className={`done-button ${action.completed ? "is-done" : ""}`} onClick={() => onToggleReviewed(action)}>
                {action.completed ? <><Check size={14} /> Reviewed</> : <><span className="empty-checkbox" /> Mark reviewed</>}
              </button>
              {action.actionType === "MODEL_SIP_STEP_UP" && (
                <button className={`scenario-button ${action.scenarioSelected ? "scenario-selected" : ""}`} onClick={() => onToggleScenario(action)}>
                  <span className="empty-checkbox" />{action.scenarioSelected ? "Remove scenario" : "Try in projection"}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function HoldingsPanel({
  holdings,
  summary,
  onEdit,
  onDelete,
  onUpdateHolding,
}: {
  holdings: SipHolding[];
  summary: ReturnType<typeof buildPortfolioDiagnostic>;
  onEdit: (holding: SipHolding) => void;
  onDelete: (holding: SipHolding) => void;
  onUpdateHolding: (holding: SipHolding) => void;
}) {
  const [sortBy, setSortBy] = useState<"value" | "gain" | "xirr">("value");
  const [detailTab, setDetailTab] = useState<"transactions" | "monthly" | "sips">("transactions");
  const [performanceHoldingId, setPerformanceHoldingId] = useState<string | null>(null);
  const [performanceLoadingId, setPerformanceLoadingId] = useState<string | null>(null);
  const [performanceError, setPerformanceError] = useState("");
  const [performanceSeries, setPerformanceSeries] = useState<{
    holdingId: string;
    navHistory: FundNavResponse;
    cashFlowDescription: string;
    snapshot: SipNavSnapshot;
    transactions: SipTransactionPerformancePoint[];
    points: MonthlySipPerformancePoint[];
  } | null>(null);
  const [navSnapshots, setNavSnapshots] = useState<Record<string, SipNavSnapshot>>({});
  const [lumpSumFormOpen, setLumpSumFormOpen] = useState(false);
  const [lumpSumDate, setLumpSumDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lumpSumAmount, setLumpSumAmount] = useState("");
  const [lumpSumSaving, setLumpSumSaving] = useState(false);
  const [lumpSumError, setLumpSumError] = useState("");
  const performanceRequestId = useRef(0);
  const rows = [...holdings].sort((a, b) => {
    if (sortBy === "gain") {
      return (
        b.currentValue -
        b.investedAmount -
        (a.currentValue - a.investedAmount)
      );
    }
    if (sortBy === "xirr") {
      const aXirr = summary.holdings.find((item) => item.holdingId === a.id)?.computedXirr ?? -Infinity;
      const bXirr = summary.holdings.find((item) => item.holdingId === b.id)?.computedXirr ?? -Infinity;
      return bXirr - aXirr;
    }
    return b.currentValue - a.currentValue;
  });
  const totalChange = changeDisplay(summary.totalInvested, summary.totalCurrentValue);

  async function loadMonthlyPerformance(holding: SipHolding) {
    if (performanceHoldingId === holding.id) {
      performanceRequestId.current += 1;
      setPerformanceHoldingId(null);
      setPerformanceLoadingId(null);
      setPerformanceError("");
      setPerformanceSeries(null);
      setLumpSumFormOpen(false);
      setLumpSumError("");
      return;
    }

    const requestId = ++performanceRequestId.current;
    setPerformanceHoldingId(holding.id);
    setDetailTab("transactions");
    setPerformanceLoadingId(holding.id);
    setPerformanceError("");
    setPerformanceSeries(null);
    setLumpSumFormOpen(false);
    setLumpSumError("");
    if (!holding.schemeCode) {
      setPerformanceLoadingId(null);
      setPerformanceError("Monthly performance is unavailable because this holding has no linked scheme code for historical NAV data.");
      return;
    }

    const result = await getNavHistory(holding.schemeCode);
    if (requestId !== performanceRequestId.current) return;
    if (result.data === null) {
      setPerformanceLoadingId(null);
      setPerformanceError(result.error);
      return;
    }
    try {
      const points = buildMonthlySipPerformance(holding.cashFlows, result.data);
      const transactionData = buildSipTransactionPerformance(
        holding.cashFlows,
        result.data,
      );
      setNavSnapshots((existing) => ({
        ...existing,
        [holding.id]: transactionData.snapshot,
      }));
      setPerformanceSeries({
        holdingId: holding.id,
        navHistory: result.data,
        cashFlowDescription: cashFlowDescription(holding),
        snapshot: transactionData.snapshot,
        transactions: transactionData.transactions,
        points,
      });
    } catch (error) {
      setPerformanceError(
        error instanceof Error ? error.message : "Could not calculate monthly performance.",
      );
    } finally {
      if (requestId === performanceRequestId.current) {
        setPerformanceLoadingId(null);
      }
    }
  }

  function cashFlowDescription(holding: SipHolding): string {
    const hasLumpSums = holding.cashFlows.some((flow) => flow.kind === "LUMP_SUM");
    if (holding.cashFlowBasis === "ACTUAL_TRANSACTIONS") {
      return "Imported transaction dates and amounts";
    }
    if (holding.cashFlowBasis === "ESTIMATED_MONTHLY" && hasLumpSums) {
      return "Estimated SIP schedule with manually recorded lump sums";
    }
    if (holding.cashFlowBasis === "ESTIMATED_MONTHLY") {
      return "Estimated monthly SIP schedule";
    }
    return "Saved cash-flow dates and amounts";
  }

  async function submitLumpSum(holding: SipHolding) {
    setLumpSumError("");
    setLumpSumSaving(true);
    try {
      if (!holding.schemeCode) {
        throw new Error("Link this holding to a scheme with a scheme code before adding a lump sum.");
      }

      let navHistory = performanceSeries?.holdingId === holding.id
        ? performanceSeries.navHistory
        : null;
      if (!navHistory) {
        const result = await getNavHistory(holding.schemeCode);
        if (result.data === null) throw new Error(result.error);
        navHistory = result.data;
      }

      const updated = addLumpSumToHolding(
        holding,
        { date: lumpSumDate, amount: Number(lumpSumAmount) },
        navHistory,
        new Date().toISOString().slice(0, 10),
      );
      const points = buildMonthlySipPerformance(updated.cashFlows, navHistory);
      const transactionData = buildSipTransactionPerformance(
        updated.cashFlows,
        navHistory,
      );
      onUpdateHolding(updated);
      setNavSnapshots((existing) => ({
        ...existing,
        [holding.id]: transactionData.snapshot,
      }));
      setPerformanceSeries({
        holdingId: holding.id,
        navHistory,
        cashFlowDescription: cashFlowDescription(updated),
        snapshot: transactionData.snapshot,
        transactions: transactionData.transactions,
        points,
      });
      setLumpSumAmount("");
      setLumpSumFormOpen(false);
    } catch (error) {
      setLumpSumError(
        error instanceof Error ? error.message : "Could not add this lump-sum investment.",
      );
    } finally {
      setLumpSumSaving(false);
    }
  }

  return (
    <section className="panel holdings-panel">
      <div className="panel-heading compact-heading">
        <div><div className="section-kicker">PORTFOLIO</div><h2>Your holdings</h2></div>
        <label className="sort-control"><SlidersHorizontal size={13} /><select value={sortBy} onChange={(event) => setSortBy(event.target.value as "value" | "gain" | "xirr")}><option value="value">Sort: current value</option><option value="gain">Sort: gain/loss</option><option value="xirr">Sort: XIRR</option></select></label>
      </div>
      <div className="holdings-table-wrap">
        <table className="holdings-table">
          <thead><tr><th>FUND</th><th title="Invested amount divided by available units; estimated for some imported schedules">AVG. NAV*</th><th title="Latest NAV when loaded; otherwise NAV implied by the saved holding value">CURRENT NAV</th><th>INVESTED (₹)</th><th>CURRENT (₹)</th><th>P&amp;L (₹)</th><th>DAY CHANGE</th><th aria-label="Holding details" /></tr></thead>
          <tbody>{rows.map((holding) => {
            const result = summary.holdings.find((item) => item.holdingId === holding.id);
            const expanded = performanceHoldingId === holding.id;
            const snapshot = navSnapshots[holding.id];
            const averageNav = holding.units && holding.units > 0
              ? holding.investedAmount / holding.units
              : null;
            const currentNav = snapshot?.nav ??
              (holding.units && holding.units > 0 ? holding.currentValue / holding.units : null);
            const profit = holding.currentValue - holding.investedAmount;
            const profitPct = holding.investedAmount > 0
              ? (profit / holding.investedAmount) * 100
              : null;
            const navChange = snapshot?.previousNav === null || !snapshot
              ? null
              : snapshot.nav - snapshot.previousNav;
            const navChangePct = navChange !== null && snapshot?.previousNav
              ? (navChange / snapshot.previousNav) * 100
              : null;
            const activeSipCount = holding.monthlySipAmount > 0 && !holding.sipCloseDate ? 1 : 0;
            const detailId = `holding-detail-${holding.id}`;
            return (
              <Fragment key={holding.id}>
                <tr className={`holding-summary-row ${expanded ? "holding-summary-row-open" : ""}`}>
                  <td>
                    <div className="fund-cell">
                      <span className="fund-avatar">{holding.schemeName.slice(0, 1)}</span>
                      <span>
                        <b>{holding.schemeName}</b>
                        <small>{holding.planType} · {categoryName(holding.category)} · {holding.amc}</small>
                      </span>
                    </div>
                  </td>
                  <td className="number-cell">{detailedNumber(averageNav)}</td>
                  <td className="number-cell" title={snapshot ? `Latest available NAV on ${snapshot.date}` : holding.valuationAsOfDate ? `Implied from holding value as of ${holding.valuationAsOfDate}` : "NAV is unavailable until historical data is loaded"}>{detailedNumber(currentNav)}</td>
                  <td className="number-cell">{detailedNumber(holding.investedAmount)}</td>
                  <td className="number-cell">{detailedNumber(holding.currentValue)}</td>
                  <td>
                    <span className={`change-cell ${profit > 0 ? "positive" : profit < 0 ? "negative" : ""}`}>
                      <b>{profit > 0 ? "+" : profit < 0 ? "−" : ""}{detailedNumber(Math.abs(profit))}</b>
                      {profitPct !== null && <small>{profitPct > 0 ? "+" : ""}{profitPct.toFixed(2)}%</small>}
                    </span>
                  </td>
                  <td>
                    {navChange !== null ? (
                      <span className={`change-cell ${navChange > 0 ? "positive" : navChange < 0 ? "negative" : ""}`}>
                        <b>{navChange > 0 ? "+" : navChange < 0 ? "−" : ""}{detailedNumber(Math.abs(navChange))}</b>
                        {navChangePct !== null && <small>{navChangePct > 0 ? "+" : ""}{navChangePct.toFixed(2)}%</small>}
                      </span>
                    ) : <span className="holdings-na">—</span>}
                  </td>
                  <td>
                    <button
                      className={`holding-expand-button ${expanded ? "is-expanded" : ""}`}
                      aria-label={`${expanded ? "Close" : "Open"} details for ${holding.schemeName}`}
                      aria-expanded={expanded}
                      aria-controls={detailId}
                      onClick={() => void loadMonthlyPerformance(holding)}
                    >
                      <ChevronDown size={17} />
                    </button>
                  </td>
                </tr>
                {expanded && (
                  <tr className="holding-detail-row">
                    <td colSpan={8}>
                      <div className="holding-detail-layout" id={detailId}>
                        <aside className="holding-detail-aside">
                          <div><small>Units</small><b>{unitsNumber(holding.units)}</b></div>
                          <div><small>Monthly SIP</small><b>{holding.monthlySipAmount > 0 ? `₹${detailedNumber(holding.monthlySipAmount)}` : "Not set"}</b></div>
                          <div><small>SIP started</small><b>{dateLabel(holding.startDate)}</b></div>
                          <div><small>XIRR</small><b>{pct(result?.computedXirr ?? null)}</b></div>
                          <div><small>SIP status</small><b>{holding.sipCloseDate ? `Closed · ${dateLabel(holding.sipCloseDate)}` : holding.monthlySipAmount > 0 ? "Active" : "No active SIP"}</b></div>
                        </aside>
                        <div className="holding-detail-main">
                          <div className="holding-detail-toolbar">
                            <span>{holding.cashFlowBasis === "ACTUAL_TRANSACTIONS" ? "Transaction dates supplied" : "Some transaction details may be estimated"}</span>
                            <div className="holding-detail-actions">
                              <button
                                className="button button-quiet lump-sum-open-button"
                                disabled={lumpSumSaving}
                                title={!holding.schemeCode ? "A linked scheme code is required to retrieve NAV" : "Add a one-time investment"}
                                onClick={() => {
                                  setLumpSumDate(new Date().toISOString().slice(0, 10));
                                  setLumpSumAmount("");
                                  setLumpSumError("");
                                  setLumpSumFormOpen((open) => !open);
                                }}
                              >
                                <Plus size={14} /> Add lump sum
                              </button>
                              <div className="holding-manage-actions">
                              <button className="icon-button" onClick={() => onEdit(holding)} title="Edit SIP" aria-label={`Edit ${holding.schemeName}`}><Pencil size={14} /></button>
                              <button className="icon-button holding-delete-button" onClick={() => onDelete(holding)} title="Delete holding" aria-label={`Delete ${holding.schemeName}`}><Trash2 size={14} /></button>
                              </div>
                            </div>
                          </div>
                          {lumpSumFormOpen && (
                            <form
                              className="lump-sum-form"
                              onSubmit={(event) => {
                                event.preventDefault();
                                void submitLumpSum(holding);
                              }}
                            >
                              <label>
                                Investment date<span className="required-mark">*</span>
                                <input
                                  type="date"
                                  required
                                  max={new Date().toISOString().slice(0, 10)}
                                  value={lumpSumDate}
                                  onChange={(event) => setLumpSumDate(event.target.value)}
                                />
                              </label>
                              <label>
                                Amount (₹)<span className="required-mark">*</span>
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  required
                                  placeholder="e.g. 10000"
                                  value={lumpSumAmount}
                                  onChange={(event) => setLumpSumAmount(event.target.value)}
                                />
                              </label>
                              <p className="lump-sum-help">{holding.schemeCode ? "NAV for the selected date will be used to calculate units. The entry is saved separately from scheduled SIP contributions." : "Link this holding to a mutual-fund scheme before adding a lump sum so NAV can be retrieved."}</p>
                              {lumpSumError && <p className="lump-sum-error" role="alert">{lumpSumError}</p>}
                              <div className="lump-sum-actions">
                                <button
                                  className="button button-primary"
                                  type="submit"
                                  disabled={lumpSumSaving || !holding.schemeCode}
                                >
                                  {lumpSumSaving ? "Adding…" : "Add investment"}
                                </button>
                                <button
                                  className="button button-quiet"
                                  type="button"
                                  disabled={lumpSumSaving}
                                  onClick={() => {
                                    setLumpSumFormOpen(false);
                                    setLumpSumAmount("");
                                    setLumpSumError("");
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          )}
                          <div className="holding-detail-tabs" role="tablist" aria-label={`${holding.schemeName} details`}>
                            <button id={`${detailId}-transactions-tab`} role="tab" aria-selected={detailTab === "transactions"} aria-controls={`${detailId}-transactions`} onClick={() => setDetailTab("transactions")}>Transactions ({holding.cashFlows.length})</button>
                            <button id={`${detailId}-monthly-tab`} role="tab" aria-selected={detailTab === "monthly"} aria-controls={`${detailId}-monthly`} onClick={() => setDetailTab("monthly")}>Monthly performance</button>
                            <button id={`${detailId}-sips-tab`} role="tab" aria-selected={detailTab === "sips"} aria-controls={`${detailId}-sips`} onClick={() => setDetailTab("sips")}>SIPs ({activeSipCount})</button>
                          </div>
                          {detailTab === "transactions" && (
                            <div id={`${detailId}-transactions`} role="tabpanel" aria-labelledby={`${detailId}-transactions-tab`}>
                              {performanceLoadingId === holding.id ? (
                                <p className="monthly-performance-status" role="status">Loading NAV and transaction details…</p>
                              ) : performanceError ? (
                                <>
                                  <p className="nav-error" role="status">{performanceError}</p>
                                  <div className="monthly-performance-table-wrap">
                                    <table className="transaction-performance-table">
                                      <thead><tr><th>DATE</th><th>TYPE</th><th>DAYS</th><th>AMOUNT (₹)</th><th>NAV</th><th>UNITS</th><th>P&amp;L (₹)</th><th>P&amp;L %</th></tr></thead>
                                      <tbody>{[...holding.cashFlows].reverse().map((flow, index) => (
                                        <tr key={`${flow.date}-${index}`}><td>{dateLabel(flow.date)}</td><td>{flow.kind === "LUMP_SUM" ? "Lump sum" : "SIP"}</td><td>—</td><td>{detailedNumber(-flow.amount)}</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>
                                      ))}</tbody>
                                    </table>
                                  </div>
                                </>
                              ) : performanceSeries ? (
                                <>
                                  <p className="monthly-performance-note">
                                    {performanceSeries.cashFlowDescription}; NAV as of {dateLabel(performanceSeries.snapshot.date)}. Units and transaction-level returns are reconstructed estimates, not statement values.
                                  </p>
                                  <div className="monthly-performance-table-wrap">
                                    <table className="transaction-performance-table">
                                      <thead><tr><th>DATE</th><th>TYPE</th><th>DAYS</th><th>AMOUNT (₹)</th><th>NAV</th><th>UNITS*</th><th>P&amp;L (₹)*</th><th>P&amp;L %*</th></tr></thead>
                                      <tbody>{performanceSeries.transactions.map((transaction, index) => (
                                        <tr key={`${transaction.date}-${index}`}>
                                          <td>{dateLabel(transaction.date)}</td>
                                          <td>{transaction.kind === "LUMP_SUM" ? "Lump sum" : holding.cashFlowBasis === "ESTIMATED_MONTHLY" ? "Estimated SIP" : "Transaction"}</td>
                                          <td>{transaction.daysHeld}</td>
                                          <td className={transaction.amount < 0 ? "negative" : ""}>{detailedNumber(transaction.amount)}</td>
                                          <td>{detailedNumber(transaction.nav)}</td>
                                          <td>{unitsNumber(transaction.units)}</td>
                                          <td className={transaction.gain !== null && transaction.gain > 0 ? "positive" : transaction.gain !== null && transaction.gain < 0 ? "negative" : ""}>{transaction.gain === null ? "—" : `${transaction.gain > 0 ? "+" : transaction.gain < 0 ? "−" : ""}${detailedNumber(Math.abs(transaction.gain))}`}</td>
                                          <td className={transaction.returnPct !== null && transaction.returnPct > 0 ? "positive" : transaction.returnPct !== null && transaction.returnPct < 0 ? "negative" : ""}>{transaction.returnPct === null ? "—" : `${transaction.returnPct > 0 ? "+" : ""}${transaction.returnPct.toFixed(2)}%`}</td>
                                        </tr>
                                      ))}</tbody>
                                    </table>
                                  </div>
                                  <p className="nav-history-note">*Estimated from contribution amount and historical NAV. Actual transaction units and charges are not available in the imported data.</p>
                                </>
                              ) : null}
                            </div>
                          )}
                          {detailTab === "monthly" && (
                            <div id={`${detailId}-monthly`} role="tabpanel" aria-labelledby={`${detailId}-monthly-tab`}>
                              {performanceLoadingId === holding.id ? (
                                <p className="monthly-performance-status" role="status">Loading monthly values…</p>
                              ) : performanceError ? (
                                <p className="nav-error" role="status">{performanceError}</p>
                              ) : performanceSeries ? (
                                <>
                                  <p className="monthly-performance-note">Cash-flow-adjusted monthly estimates using historical NAV; not statement figures. Latest NAV: {dateLabel(performanceSeries.snapshot.date)}.</p>
                                  <div className="nav-history-chart monthly-performance-chart">
                                    <ResponsiveContainer width="100%" height="100%">
                                      <LineChart data={performanceSeries.points}>
                                        <CartesianGrid stroke="#edf0eb" vertical={false} />
                                        <XAxis dataKey="month" tickFormatter={(month: string) => month.slice(2)} tick={{ fill: "#919b95", fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={30} />
                                        <YAxis tick={{ fill: "#919b95", fontSize: 10 }} axisLine={false} tickLine={false} width={48} tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`} />
                                        <Tooltip
                                          formatter={(value, name) => [inr(Number(value)), name === "value" ? "Month-end value" : "Net invested"]}
                                          labelFormatter={(month) => new Date(`${String(month)}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}
                                          contentStyle={{ border: "1px solid #e8ece8", borderRadius: 10, fontSize: 11 }}
                                        />
                                        <Line type="monotone" dataKey="value" name="Month-end value" stroke="#347563" strokeWidth={2} dot={false} activeDot={{ r: 3 }} />
                                        <Line type="monotone" dataKey="cumulativeInvested" name="Net invested" stroke="#b89966" strokeWidth={1.5} dot={false} />
                                      </LineChart>
                                    </ResponsiveContainer>
                                  </div>
                                  <div className="monthly-performance-table-wrap">
                                    <table className="transaction-performance-table monthly-detail-table">
                                      <thead><tr><th>MONTH</th><th>NET INVESTED (₹)</th><th>INVESTED TO DATE (₹)</th><th>MONTH-END VALUE (₹)</th><th>MONTHLY P&amp;L (₹)</th><th>RETURN*</th></tr></thead>
                                      <tbody>{[...performanceSeries.points].reverse().map((point) => (
                                        <tr key={point.month}>
                                          <td>{new Date(`${point.month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" })}</td>
                                          <td>{detailedNumber(point.netContribution)}</td>
                                          <td>{detailedNumber(point.cumulativeInvested)}</td>
                                          <td>{detailedNumber(point.value)}</td>
                                          <td className={point.gain > 0 ? "positive" : point.gain < 0 ? "negative" : ""}>{point.gain > 0 ? "+" : point.gain < 0 ? "−" : ""}{detailedNumber(Math.abs(point.gain))}</td>
                                          <td className={point.returnPct !== null && point.returnPct > 0 ? "positive" : point.returnPct !== null && point.returnPct < 0 ? "negative" : ""}>{point.returnPct === null ? "—" : `${point.returnPct > 0 ? "+" : ""}${point.returnPct.toFixed(2)}%`}</td>
                                        </tr>
                                      ))}</tbody>
                                    </table>
                                  </div>
                                  <p className="nav-history-note">*Monthly return is a cash-flow-adjusted Modified Dietz estimate and is not annualized.</p>
                                </>
                              ) : null}
                            </div>
                          )}
                          {detailTab === "sips" && (
                            <div id={`${detailId}-sips`} className="holding-sip-details" role="tabpanel" aria-labelledby={`${detailId}-sips-tab`}>
                              <div><small>Monthly amount</small><b>{holding.monthlySipAmount > 0 ? `₹${detailedNumber(holding.monthlySipAmount)}` : "Not set"}</b></div>
                              <div><small>Status</small><b>{holding.sipCloseDate ? "Closed" : holding.monthlySipAmount > 0 ? "Active" : "No active SIP"}</b></div>
                              <div><small>Start date</small><b>{dateLabel(holding.startDate)}</b></div>
                              <div><small>Close date</small><b>{holding.sipCloseDate ? dateLabel(holding.sipCloseDate) : "—"}</b></div>
                              <p>This holding stores one SIP schedule. Separate folio numbers and pledged units are not currently available in the portfolio data.</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}</tbody>
          <tfoot>
            <tr className="holdings-total-row">
              <th scope="row">Portfolio total</th>
              <td>—</td>
              <td>—</td>
              <td className="number-cell">{detailedNumber(summary.totalInvested)}</td>
              <td className="number-cell">{detailedNumber(summary.totalCurrentValue)}</td>
              <td>
                <span className={`change-cell ${totalChange.className}`}>
                  <b>{detailedNumber(summary.totalCurrentValue - summary.totalInvested)}</b>
                  {summary.totalInvested > 0 && <small>{(((summary.totalCurrentValue - summary.totalInvested) / summary.totalInvested) * 100).toFixed(2)}%</small>}
                </span>
              </td>
              <td>—</td>
              <td>—</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="footnote">*Average NAV is estimated from invested amount and units. Transaction-level units and P&amp;L are reconstructed from cash-flow amounts and NAV; they are not statement figures. Day change compares the latest available NAV with the previous available NAV.</p>
    </section>
  );
}

function OverlapPanel({ summary }: { summary: ReturnType<typeof buildPortfolioDiagnostic> }) {
  const pairs = [...summary.overlapPairs].sort((a, b) => b.overlapPct - a.overlapPct);
  return (
    <section className="panel overlap-panel">
      <div className="panel-heading compact-heading">
        <div><div className="section-kicker">CONCENTRATION CHECK</div><h2>Stock overlap</h2></div>
        <span className="tiny-pill">Top holdings only</span>
      </div>
      {pairs.length === 0 ? <div className="overlap-empty">Add top stock holdings to compare overlap.</div> : (
        <div className="overlap-list">{pairs.map((pair) => (
          <div className="overlap-row" key={`${pair.holdingAId}-${pair.holdingBId}`}>
            <div className="overlap-names"><span>{pair.schemeA.split(" — ")[0]}</span><span className="overlap-amp">&amp;</span><span>{pair.schemeB.split(" — ")[0]}</span></div>
            <div className="overlap-meter"><i><em className={pair.isHighOverlap ? "high-overlap" : ""} style={{ width: `${Math.min(pair.overlapPct, 100)}%` }} /></i><span className={pair.isHighOverlap ? "negative" : ""}>{Math.round(pair.overlapPct)}%</span></div>
            <small>{pair.sharedStocksCount} shared stocks</small>
          </div>
        ))}</div>
      )}
      <div className="overlap-footnote"><CircleHelp size={13} /> Based on supplied top holdings only. Full portfolio overlap may differ.</div>
    </section>
  );
}

export default function DashboardClient({
  section = "overview",
}: {
  section?: DashboardSection;
}) {
  const [isInitialized, setIsInitialized] = useState(false);
  const [holdings, setHoldings] = useState<SipHolding[] | null>(null);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [selectedScenarioIds, setSelectedScenarioIds] = useState<string[]>([]);
  const [includeScenarios, setIncludeScenarios] = useState(true);
  const [editingHolding, setEditingHolding] = useState<SipHolding | null>();
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const saved = readPortfolio();
      const source = readPortfolioSource();
      let cleanHoldings = saved;
      if (source === "demo") {
        clearPortfolio();
        cleanHoldings = [];
      } else if (saved) {
        cleanHoldings = removeSampleHoldings(saved);
        if (cleanHoldings.length !== saved.length) {
          if (cleanHoldings.length > 0) savePortfolio(cleanHoldings);
          else clearPortfolio();
        }
      }
      setHoldings(cleanHoldings ?? []);
      setCompletedIds(readCompletedActions());
      setSelectedScenarioIds(readSelectedScenarios());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not read the saved portfolio.");
    } finally {
      setIsInitialized(true);
    }
  }, []);

  const summary = useMemo(
    () =>
      holdings?.length
        ? buildPortfolioDiagnostic(
            holdings,
            undefined,
            completedIds,
            selectedScenarioIds,
          )
        : null,
    [holdings, completedIds, selectedScenarioIds],
  );

  function toggleReviewed(action: NextActionCard) {
    const next = action.completed
      ? completedIds.filter((id) => id !== action.id)
      : [...completedIds, action.id];
    setCompletedIds(next);
    saveCompletedActions(next);
  }

  function toggleScenario(action: NextActionCard) {
    const next = action.scenarioSelected
      ? selectedScenarioIds.filter((id) => id !== action.id)
      : [...selectedScenarioIds, action.id];
    setSelectedScenarioIds(next);
    saveSelectedScenarios(next);
  }

  function saveHolding(holding: SipHolding) {
    if (!holdings) return;
    const alreadyExists = holdings.some((item) => item.id === holding.id);
    const updated = alreadyExists
      ? holdings.map((item) => item.id === holding.id ? holding : item)
      : [...holdings, holding];
    savePortfolio(updated);
    setHoldings(updated);
    setCompletedIds([]);
    setSelectedScenarioIds([]);
    saveCompletedActions([]);
    saveSelectedScenarios([]);
    setEditingHolding(undefined);
  }

  function deleteHolding(holding: SipHolding) {
    if (!holdings || !window.confirm(`Delete ${holding.schemeName} from this portfolio?`)) return;
    const remaining = holdings.filter((item) => item.id !== holding.id);
    savePortfolio(remaining);
    setHoldings(remaining);
    setCompletedIds([]);
    setSelectedScenarioIds([]);
    saveCompletedActions([]);
    saveSelectedScenarios([]);
  }

  function exportPortfolio() {
    if (!holdings) return;
    const blob = new Blob([JSON.stringify({
      exportedAt: new Date().toISOString(),
      holdings,
      reviewedActionIds: completedIds,
      selectedScenarioIds,
    }, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = "investwise-portfolio.json";
    anchor.click();
    URL.revokeObjectURL(href);
  }

  function deleteLocalData() {
    if (!window.confirm("Delete the portfolio and saved review/simulation state from this browser? This cannot be undone. Export first if you need a copy.")) return;
    clearPortfolio();
    setHoldings([]);
    setCompletedIds([]);
    setSelectedScenarioIds([]);
  }

  if (error) {
    return <main className="dashboard-error"><span className="brand-mark"><Leaf size={19} /></span><h1>We couldn&apos;t read this portfolio.</h1><p>{error}</p><Link className="button button-primary" href="/">Return to setup</Link></main>;
  }
  if (!isInitialized) {
    return <main className="dashboard-loading"><span className="brand-mark"><Leaf size={19} /></span><span>Opening your portfolio…</span></main>;
  }
  if (holdings === null || holdings.length === 0 || !summary) {
    return (
      <main className="empty-portfolio-page">
        <header className="empty-portfolio-nav">
          <Link className="brand-lockup" href="/">
            <span className="brand-mark"><Leaf size={19} strokeWidth={2.5} /></span>
            <span>investwise<span className="brand-period">.</span></span>
          </Link>
          <span className="privacy-chip"><ShieldCheck size={14} /> Private by design</span>
        </header>
        <section className="empty-portfolio-content">
          <div className="eyebrow"><span className="eyebrow-dot" /> YOUR PORTFOLIO STARTS HERE</div>
          <h1>Let&apos;s bring your investments into focus.</h1>
          <p className="empty-portfolio-description">
            Add your investments to see what&apos;s working well, what may be worth reviewing,
            and the assumptions behind each insight.
          </p>
          <div className="empty-portfolio-options">
            <article className="empty-portfolio-option empty-portfolio-option-primary">
              <span className="empty-portfolio-option-icon"><FileUp size={19} /></span>
              <h2>Import a portfolio CSV</h2>
              <p>Already have your holdings in a supported CSV? Import them to start your review.</p>
              <Link className="button button-primary" href="/">
                Go to import <ArrowRight size={15} />
              </Link>
            </article>
            <article className="empty-portfolio-option">
              <span className="empty-portfolio-option-icon"><Plus size={19} /></span>
              <h2>Add an investment manually</h2>
              <p>Enter a SIP or fund holding now. You can add more investments later.</p>
              <button className="button button-secondary" onClick={() => setEditingHolding(null)}>
                Add your first SIP <ArrowRight size={15} />
              </button>
            </article>
          </div>
          <div className="empty-portfolio-next">
            <b>What happens next?</b>
            <span>Your overview will surface portfolio observations and review prompts. Detailed checklists live under Next actions.</span>
          </div>
          <p className="empty-portfolio-privacy"><ShieldCheck size={14} /> Your portfolio stays in this browser. No account or cloud sync.</p>
        </section>
        {editingHolding !== undefined && (
          <HoldingEditor
            onCancel={() => setEditingHolding(undefined)}
            onSave={saveHolding}
          />
        )}
      </main>
    );
  }

  const actualTransactionFlows = holdings.every(
    (holding) => holding.cashFlowBasis === "ACTUAL_TRANSACTIONS",
  );
  const estimatedCashFlows = holdings.some(
    (holding) => holding.cashFlowBasis === "ESTIMATED_MONTHLY",
  );
  const xirrLabel = actualTransactionFlows
    ? "PORTFOLIO XIRR"
    : estimatedCashFlows
      ? "ESTIMATED PORTFOLIO XIRR"
      : "XIRR · FLOW DATES UNVERIFIED";
  const insights = buildPortfolioInsights(holdings, summary);
  const sectionDetails: Record<DashboardSection, { title: string; heading: string; description: string }> = {
    overview: {
      title: "Portfolio overview",
      heading: "Your portfolio checkup",
      description: "Understand the supplied data and what may be worth reviewing.",
    },
    actions: {
      title: "Next actions",
      heading: "Review prompts",
      description: "Explore educational prompts generated from your portfolio data.",
    },
    holdings: {
      title: "Holdings",
      heading: "Your holdings",
      description: "Compare invested amounts, current values, and holding-level indicators.",
    },
    overlap: {
      title: "Overlap check",
      heading: "Stock overlap",
      description: "Review potential concentration across the funds in your portfolio.",
    },
  };
  const currentSection = sectionDetails[section];

  return (
    <div className="dashboard-shell">
      <aside className="sidebar">
        <Link className="brand-lockup" href="/"><span className="brand-mark"><Leaf size={19} strokeWidth={2.5} /></span><span>investwise<span className="brand-period">.</span></span></Link>
        <div className="sidebar-label">WORKSPACE</div>
        <Link className={`sidebar-link ${section === "overview" ? "active" : ""}`} href="/dashboard"><span className="sidebar-icon">▦</span>Portfolio overview</Link>
        <Link className={`sidebar-link ${section === "actions" ? "active" : ""}`} href="/dashboard/actions"><span className="sidebar-icon">✳</span>Next actions<span className="sidebar-count">{summary.actions.length}</span></Link>
        <Link className={`sidebar-link ${section === "holdings" ? "active" : ""}`} href="/dashboard/holdings"><span className="sidebar-icon">◫</span>Holdings</Link>
        <Link className={`sidebar-link ${section === "overlap" ? "active" : ""}`} href="/dashboard/overlap"><span className="sidebar-icon">⌗</span>Overlap check</Link>
        <div className="sidebar-spacer" />
        <div className="sidebar-privacy"><ShieldCheck size={16} /><span><b>Your data stays in this browser</b><small>No InvestWise account or cloud sync</small><button onClick={deleteLocalData}>Delete local data</button></span></div>
        <div className="sidebar-bottom"><span>PHASE 1 · DETERMINISTIC</span><span>v0.1.0</span></div>
      </aside>
      <main className="dashboard-main">
        <header className="dashboard-header">
        <div><div className="breadcrumb">Workspace <span>/</span> {currentSection.title}</div><h1>{currentSection.heading}</h1><p>{currentSection.description}</p></div>
          <div className="header-actions">
            <Link href="/" className="button button-quiet"><SlidersHorizontal size={15} /> Edit portfolio</Link>
            <button className="button button-primary" onClick={() => setEditingHolding(null)}><Plus size={15} /> Add fund</button>
            <button className="button button-quiet" onClick={exportPortfolio}><Download size={15} /> Export JSON</button>
            <button className="button button-quiet delete-data-button" onClick={deleteLocalData}><Trash2 size={14} /> Delete local data</button>
          </div>
        </header>

        <div className="data-quality-notice"><ShieldCheck size={15} /><span><b>Local-first portfolio.</b> Stored only in this browser. {estimatedCashFlows ? "CSV/manual cash flows use estimated installment dates. Manual SIP invested amounts and values are estimated from the SIP schedule and third-party NAV history, so XIRR and holding-period figures are approximate. " : ""}Benchmark TRI is not connected, so no market-verified fund-vs-benchmark conclusion is available.</span></div>

        {section === "overview" && (
          <>
            <section className="insights-section" aria-labelledby="insights-heading">
              <div className="insights-heading">
                <div>
                  <div className="section-kicker">A CLEARER VIEW OF YOUR PORTFOLIO</div>
                  <h2 id="insights-heading">Key insights</h2>
                  <p>What the information you provided suggests—and what may be worth a closer look.</p>
                </div>
                <span className="tiny-pill">Observations, not advice</span>
              </div>
              <div className="insights-grid">
                <article className="insight-group insight-group-positive">
                  <div className="insight-group-title"><Check size={15} /><h3>What looks good</h3></div>
                  <ul>
                    {insights.looksGood.map((insight) => (
                      <li key={insight.title}><b>{insight.title}</b><span>{insight.detail}</span></li>
                    ))}
                  </ul>
                </article>
                <article className="insight-group insight-group-review">
                  <div className="insight-group-title"><CircleHelp size={15} /><h3>What could be better</h3></div>
                  <ul>
                    {insights.worthReviewing.map((insight) => (
                      <li key={insight.title}><b>{insight.title}</b><span>{insight.detail}</span></li>
                    ))}
                  </ul>
                  {summary.actions.length > 0 && (
                    <Link className="insight-link" href="/dashboard/actions">
                      Explore all {summary.actions.length} next actions <ArrowRight size={14} />
                    </Link>
                  )}
                </article>
              </div>
            </section>
            <section className="kpi-grid">
              <div className="kpi-card"><div className="kpi-label">TOTAL INVESTED <span className="kpi-icon kpi-icon-olive">₹</span></div><b className="kpi-value">{inr(summary.totalInvested, true)}</b><span className="kpi-foot">{summary.fundCount} funds across {new Set(holdings.map((holding) => holding.category)).size} categories</span></div>
              <div className="kpi-card"><div className="kpi-label">CURRENT VALUE <span className="kpi-icon kpi-icon-mint">↗</span></div><b className="kpi-value">{inr(summary.totalCurrentValue, true)}</b><span className={`kpi-foot ${summary.totalCurrentValue >= summary.totalInvested ? "positive" : "negative"}`}>{summary.totalCurrentValue >= summary.totalInvested ? "+" : "−"}{inr(Math.abs(summary.totalCurrentValue - summary.totalInvested), true)} total change</span></div>
              <div className="kpi-card"><div className="kpi-label">{xirrLabel} <span className="kpi-icon kpi-icon-blue">%</span></div><b className="kpi-value">{pct(summary.portfolioXirr)}</b><span className="kpi-foot">{actualTransactionFlows ? "From supplied dated cash flows" : "Based on estimated or unverified cash-flow dates"}</span></div>
              <div className="kpi-card"><div className="kpi-label">EST. ANNUAL FEE DIFFERENCE <span className="kpi-icon kpi-icon-sand">₹</span></div><b className="kpi-value">{inr(summary.estimatedAnnualFeeDragInr, true)}</b><span className="kpi-foot">Category baseline/fallback estimate; verify current TER</span></div>
              <div className="kpi-card"><div className="kpi-label">ACTIVE FLAGS <span className="kpi-icon kpi-icon-rose">!</span></div><b className="kpi-value">{listActiveFlags(summary)}</b><span className="kpi-foot">{summary.actions.length} rule-based review prompts</span></div>
            </section>
            <div className="dashboard-primary-grid">
              <ProjectionPanel holdings={holdings} summary={summary} actions={summary.actions} includeScenarios={includeScenarios} setIncludeScenarios={setIncludeScenarios} />
              <AllocationPanel holdings={holdings} />
            </div>
          </>
        )}
        {section === "actions" && <ActionFeed actions={summary.actions} onToggleReviewed={toggleReviewed} onToggleScenario={toggleScenario} />}
        {section === "holdings" && <HoldingsPanel holdings={holdings} summary={summary} onEdit={setEditingHolding} onDelete={deleteHolding} onUpdateHolding={saveHolding} />}
        {section === "overlap" && <OverlapPanel summary={summary} />}
        <footer className="dashboard-footer"><span>investwise<span className="brand-period">.</span></span><span><ShieldCheck size={13} /> Analytical diagnostic tool for educational purposes only. Not SEBI-registered investment advice.</span><Link href="/">Switch portfolio <ArrowRight size={12} /></Link></footer>
      </main>
      {editingHolding !== undefined && (
        <HoldingEditor
          existing={editingHolding ?? undefined}
          onCancel={() => setEditingHolding(undefined)}
          onSave={saveHolding}
        />
      )}
    </div>
  );
}
