import type { FundNavResponse } from "@/lib/services/mfapi";
import type { CashFlow } from "@/types/portfolio";
import { addMonths, monthsBetween, parseDate } from "./dates";
import { IsoDateSchema } from "@/types/portfolio";

const NAV_LOOKUP_TOLERANCE_DAYS = 7;
const DAY_MS = 86_400_000;

export interface SipValuation {
  investedAmount: number;
  currentValue: number;
  units: number;
  cashFlows: CashFlow[];
  valuationAsOfDate: string;
}

function toIsoDate(amfiDate: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(amfiDate);
  if (!match) return null;
  const isoDate = `${match[3]}-${match[2]}-${match[1]}`;
  return IsoDateSchema.safeParse(isoDate).success ? isoDate : null;
}

export function estimateSipValuation(
  input: {
    monthlySipAmount: number;
    startDate: string;
    sipCloseDate?: string;
  },
  navHistory: FundNavResponse,
  asOfDate: string,
): SipValuation {
  const navPoints = navHistory.data
    .flatMap((point) => {
      const date = toIsoDate(point.date);
      return date && point.nav > 0 && date <= asOfDate
        ? [{ date, nav: point.nav }]
        : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const latestNav = navPoints.at(-1);
  if (!latestNav) {
    throw new Error("No usable NAV history is available to estimate this SIP's value.");
  }

  const endDate = input.sipCloseDate ?? asOfDate;
  const monthCount = input.sipCloseDate
    ? (Number(endDate.slice(0, 4)) - Number(input.startDate.slice(0, 4))) * 12 +
      Number(endDate.slice(5, 7)) -
      Number(input.startDate.slice(5, 7)) +
      1
    : monthsBetween(input.startDate, asOfDate) + 1;
  const installmentCount = Math.min(600, Math.max(0, monthCount));
  const cashFlows: CashFlow[] = [];
  let units = 0;

  for (let index = 0; index < installmentCount; index += 1) {
    const scheduledDate = addMonths(input.startDate, index);
    const contributionDate =
      input.sipCloseDate && index === installmentCount - 1 &&
      scheduledDate > input.sipCloseDate
        ? input.sipCloseDate
        : scheduledDate;
    const navOnOrAfter = navPoints.find(
      (point) => point.date >= contributionDate,
    );
    const nav = navOnOrAfter ?? latestNav;
    const navOffsetDays =
      (parseDate(nav.date).getTime() - parseDate(contributionDate).getTime()) /
      DAY_MS;
    if (Math.abs(navOffsetDays) > NAV_LOOKUP_TOLERANCE_DAYS) {
      throw new Error(
        "NAV history is not available near every SIP installment date. Check the SIP start date or try again later.",
      );
    }
    units += input.monthlySipAmount / nav.nav;
    cashFlows.push({
      date: navOnOrAfter ? navOnOrAfter.date : contributionDate,
      amount: -input.monthlySipAmount,
    });
  }

  const investedAmount = input.monthlySipAmount * installmentCount;
  const currentValue = units * latestNav.nav;
  if (!Number.isFinite(currentValue)) {
    throw new Error("Could not calculate a valid SIP value from the available NAV history.");
  }

  return {
    investedAmount,
    currentValue,
    units,
    cashFlows,
    valuationAsOfDate: latestNav.date,
  };
}
