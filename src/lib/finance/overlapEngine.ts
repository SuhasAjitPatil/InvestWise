import type { OverlapPair, SipHolding } from "@/types/portfolio";

function normalizedKey(isin: string, stockName: string): string {
  const normalizedIsin = isin.trim().toUpperCase();
  return normalizedIsin || stockName.trim().replace(/\s+/g, " ").toUpperCase();
}

export function calculateOverlap(holdings: SipHolding[]): OverlapPair[] {
  const pairs: OverlapPair[] = [];
  for (let i = 0; i < holdings.length; i += 1) {
    const holdingA = holdings[i];
    if (!holdingA.topHoldings?.length) continue;
    for (let j = i + 1; j < holdings.length; j += 1) {
      const holdingB = holdings[j];
      if (!holdingB.topHoldings?.length) continue;

      const stocksB = new Map(
        holdingB.topHoldings.map((stock) => [
          normalizedKey(stock.isin, stock.stockName),
          stock.weightPct,
        ]),
      );
      let overlapPct = 0;
      let sharedStocksCount = 0;
      for (const stock of holdingA.topHoldings) {
        const weightB = stocksB.get(normalizedKey(stock.isin, stock.stockName));
        if (weightB === undefined) continue;
        overlapPct += Math.min(stock.weightPct, weightB);
        sharedStocksCount += 1;
      }

      pairs.push({
        holdingAId: holdingA.id,
        holdingBId: holdingB.id,
        schemeA: holdingA.schemeName,
        schemeB: holdingB.schemeName,
        overlapPct,
        sharedStocksCount,
        isHighOverlap: overlapPct >= 40,
      });
    }
  }
  return pairs;
}
