# InvestWise

InvestWise is a local-first, explainable SIP portfolio checkup for DIY investors. It provides deterministic educational review prompts and hypothetical contribution scenarios—not personalized investment instructions or forecasts. New portfolios start empty and are populated with user-provided holdings only.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Import a CSV or add holdings manually. The current importer accepts a generic CSV with one holding per row; it does not yet parse arbitrary broker or consolidated account statement files. Portfolio data, review status, and scenario choices are stored in this browser's `localStorage`; there is no InvestWise account, cloud sync, or transaction capability. Export before using **Delete local data** if you need a copy.

An empty dashboard guides users to import a CSV or add their first holding. Once holdings are present, **Portfolio overview** shows factual portfolio observations and rule-based review prompts; the full checklists remain under **Next actions**. Insights only reflect the supplied data and supported checks, so missing or estimated inputs can limit their accuracy.

## Validation

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

## Inputs and calculations

- CSV imports currently synthesize evenly spaced monthly cash flows from supplied totals. Manually entered SIP amounts are estimated from the monthly contribution and active months; units/current value are estimated using historical NAV from the third-party `mfapi.in` service and assumed monthly investment dates. These are approximations, not transaction-statement calculations.
- Fund-house and scheme selection uses the official AMFI NAV report catalog. The dashboard's NAV chart is display-only, but its underlying third-party NAV history is used to estimate manually entered SIP values; it does not provide benchmark TRI data.
- Add or edit a SIP from the dashboard or setup page. SIP amount and start date are required; portfolio values can be added later. A closed SIP can include its close date; this stops future projection contributions and caps estimated SIP cash flows at the close month. When total invested amount is supplied without transaction dates, monthly cash flows are estimated evenly across the active SIP period. AMFI provides the selected scheme, plan, and broad category; units, TER, benchmark, and exit-load details are not currently sourced or guessed. Fee estimates use a disclosed category fallback, and exit-load estimates are omitted when that detail is unavailable.
- No licensed benchmark TRI feed is connected. Portfolios do not receive market-verified benchmark conclusions.
- Fee differences use category baselines or a documented fallback estimate. Verify scheme expense ratios with the AMC; the illustration is not a guaranteed saving.
- Overlap uses supplied top holdings only. Holding-period estimates are informational and do not calculate tax liability.
- Marking a prompt reviewed does not alter projections. Only explicitly selected hypothetical SIP-contribution scenarios affect the projection; the return assumption remains constant.
- Before offering a public service, validate data-provider commercial rights, security and privacy controls, and the regulatory status of personalized financial prompts with qualified professionals.

> Analytical diagnostic tool for educational purposes only. Not SEBI-registered investment advice.
