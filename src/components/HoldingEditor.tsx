"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle, X } from "lucide-react";
import {
  fetchAmfiFundHouses,
  fetchAmfiSchemes,
  type AmfiScheme,
} from "@/lib/services/amfiCatalog";
import { buildManualHolding } from "@/lib/manualHolding";
import { getNavHistory } from "@/lib/services/mfapi";
import {
  estimateSipValuation,
  type SipValuation,
} from "@/lib/finance/sipValuation";
import { todayIso } from "@/lib/finance/dates";
import {
  ManualHoldingSchema,
  type FundCategory,
  type SipHolding,
} from "@/types/portfolio";

const categoryOptions: { value: FundCategory; label: string }[] = [
  { value: "LARGE_CAP", label: "Large cap" },
  { value: "FLEXI_CAP", label: "Flexi / multi cap" },
  { value: "MID_CAP", label: "Mid cap" },
  { value: "SMALL_CAP", label: "Small cap" },
  { value: "ELSS", label: "ELSS / tax saver" },
  { value: "INDEX", label: "Index" },
  { value: "HYBRID", label: "Hybrid" },
  { value: "DEBT", label: "Debt" },
  { value: "OTHER", label: "Other / not sure" },
];

function optionLabel(scheme: AmfiScheme): string {
  return `${scheme.schemeName} · ${scheme.plan} · ${scheme.option}`;
}

function planType(scheme: AmfiScheme | undefined, existing?: SipHolding) {
  const plan = scheme?.plan.toLowerCase();
  if (plan?.includes("regular")) return "REGULAR" as const;
  if (plan?.includes("direct")) return "DIRECT" as const;
  return existing?.planType ?? "DIRECT";
}

function existingScheme(holding: SipHolding): AmfiScheme {
  return {
    schemeCode: Number(holding.schemeCode) || 0,
    schemeName: holding.schemeName,
    amc: holding.amc,
    plan: holding.planType === "DIRECT" ? "Direct Plan" : "Regular Plan",
    option: "Saved holding",
    category: holding.category,
    nav: 0,
    navDate: "",
  };
}

export default function HoldingEditor({
  existing,
  onSave,
  onCancel,
}: {
  existing?: SipHolding;
  onSave: (holding: SipHolding) => void;
  onCancel: () => void;
}) {
  const [fundHouses, setFundHouses] = useState<string[]>([]);
  const [fundHouse, setFundHouse] = useState(existing?.amc ?? "");
  const [schemes, setSchemes] = useState<AmfiScheme[]>([]);
  const [schemeCode, setSchemeCode] = useState(
    existing?.schemeCode ?? (existing ? "saved" : ""),
  );
  const [category, setCategory] = useState<FundCategory>(
    existing?.category ?? "OTHER",
  );
  const [sipOpen, setSipOpen] = useState(!existing?.sipCloseDate);
  const [loadingFundHouses, setLoadingFundHouses] = useState(true);
  const [loadingSchemes, setLoadingSchemes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    let active = true;
    fetchAmfiFundHouses().then((result) => {
      if (!active) return;
      if (result.data === null) {
        setCatalogError(result.error);
      } else {
        setFundHouses(result.data);
      }
      setLoadingFundHouses(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!fundHouse) {
      setSchemes([]);
      setSchemeCode("");
      return;
    }

    let active = true;
    setSchemes([]);
    setSchemeCode("");
    setCatalogError("");
    setLoadingSchemes(true);
    fetchAmfiSchemes(fundHouse).then((result) => {
      if (!active) return;
      if (result.data === null) {
        setCatalogError(result.error);
        if (existing?.amc === fundHouse) {
          setSchemeCode("saved");
        }
      } else {
        setSchemes(result.data);
        const savedScheme = existing?.amc === fundHouse
          ? result.data.find(
              (scheme) => String(scheme.schemeCode) === existing.schemeCode,
            )
          : undefined;
        if (savedScheme) {
          setSchemeCode(String(savedScheme.schemeCode));
          setCategory(existing?.category ?? savedScheme.category);
        } else if (existing?.amc === fundHouse) {
          setSchemeCode("saved");
          setCatalogError(
            "This saved scheme is not in the latest AMFI list. You can still update its SIP details without changing the saved scheme.",
          );
        }
      }
      setLoadingSchemes(false);
    });
    return () => {
      active = false;
    };
  }, [fundHouse, existing]);

  const fallbackScheme =
    existing && existing.amc === fundHouse
      ? existingScheme(existing)
      : undefined;
  const selectedScheme = useMemo(
    () =>
      schemeCode === "saved"
        ? fallbackScheme
        : schemes.find((scheme) => String(scheme.schemeCode) === schemeCode),
    [schemes, schemeCode, fallbackScheme],
  );
  function handleFundHouseChange(value: string) {
    setFundHouse(value);
    setCategory("OTHER");
    setCatalogError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    if (!selectedScheme) {
      setFormError("Select a fund house and scheme from the AMFI list first.");
      return;
    }

    const formData = new FormData(event.currentTarget);
    const parsed = ManualHoldingSchema.safeParse({
      amc: selectedScheme.amc,
      schemeName: selectedScheme.schemeName,
      schemeCode: selectedScheme.schemeCode > 0
        ? String(selectedScheme.schemeCode)
        : undefined,
      category,
      planType: planType(selectedScheme, existing),
      monthlySipAmount: formData.get("monthlySipAmount"),
      startDate: formData.get("startDate"),
      sipCloseDate: sipOpen ? undefined : formData.get("sipCloseDate"),
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues.map((issue) => issue.message).join(" "));
      return;
    }

    setSaving(true);
    try {
      const selectedSchemeCode =
        selectedScheme.schemeCode > 0
          ? String(selectedScheme.schemeCode)
          : undefined;
      const sameScheme =
        existing !== undefined &&
        existing.amc === selectedScheme.amc &&
        existing.schemeName === selectedScheme.schemeName &&
        existing.schemeCode === selectedSchemeCode;
      const unchangedSchedule =
        sameScheme &&
        existing.monthlySipAmount === parsed.data.monthlySipAmount &&
        existing.startDate === parsed.data.startDate &&
        existing.sipCloseDate === parsed.data.sipCloseDate;
      const preserveExistingValues =
        unchangedSchedule &&
        existing.cashFlows.length > 0 &&
        (existing.cashFlowBasis === "ACTUAL_TRANSACTIONS" ||
          (existing.investedAmount > 0 && existing.currentValue > 0));

      let valuation: SipValuation | undefined;
      if (!preserveExistingValues) {
        if (!selectedSchemeCode) {
          throw new Error(
            "NAV history is unavailable for this saved scheme, so its value cannot be estimated.",
          );
        }
        const navResult = await getNavHistory(selectedSchemeCode);
        if (navResult.data === null) {
          throw new Error(navResult.error);
        }
        valuation = estimateSipValuation(
          {
            monthlySipAmount: parsed.data.monthlySipAmount,
            startDate: parsed.data.startDate,
            sipCloseDate: parsed.data.sipCloseDate,
          },
          navResult.data,
          todayIso(),
        );
      }

      const holding = buildManualHolding(
        valuation
          ? {
              ...parsed.data,
              investedAmount: valuation.investedAmount,
              currentValue: valuation.currentValue,
              units: valuation.units,
            }
          : parsed.data,
        existing,
      );
      onSave(
        valuation
          ? {
              ...holding,
              cashFlows: valuation.cashFlows,
              cashFlowBasis: "ESTIMATED_MONTHLY",
              units: valuation.units,
              valuationAsOfDate: valuation.valuationAsOfDate,
            }
          : holding,
      );
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Could not save this holding.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="holding-editor-backdrop" role="presentation">
      <section
        aria-labelledby="holding-editor-title"
        aria-modal="true"
        className="holding-editor"
        role="dialog"
      >
        <div className="holding-editor-heading">
          <div>
            <span className="section-kicker">
              {existing ? "UPDATE YOUR PORTFOLIO" : "ADD TO YOUR PORTFOLIO"}
            </span>
            <h2 id="holding-editor-title">
              {existing ? "Edit mutual fund SIP" : "Add a mutual fund SIP"}
            </h2>
            <p>Choose the fund house first, then select the exact scheme and plan.</p>
          </div>
          <button
            aria-label="Close holding form"
            className="icon-button"
            onClick={onCancel}
            disabled={saving}
            type="button"
          >
            <X size={17} />
          </button>
        </div>

        <form className="holding-editor-form" onSubmit={handleSubmit}>
          <label>
            <span>Fund house <span aria-hidden="true" className="required-mark">*</span></span>
            <select
              onChange={(event) => handleFundHouseChange(event.target.value)}
              required
              value={fundHouse}
            >
              <option value="">
                {loadingFundHouses ? "Loading fund houses…" : "Choose a fund house"}
              </option>
              {fundHouses.map((house) => (
                <option key={house} value={house}>{house}</option>
              ))}
              {existing && !fundHouses.includes(existing.amc) && (
                <option value={existing.amc}>{existing.amc} · saved holding</option>
              )}
            </select>
          </label>

          <label>
            <span>Mutual fund scheme <span aria-hidden="true" className="required-mark">*</span></span>
            <span className="scheme-select-wrap">
              <select
                disabled={!fundHouse || loadingSchemes || (schemes.length === 0 && !fallbackScheme)}
                onChange={(event) => {
                  setSchemeCode(event.target.value);
                  const chosen = schemes.find(
                    (scheme) => String(scheme.schemeCode) === event.target.value,
                  );
                  if (chosen) setCategory(chosen.category);
                }}
                required
                value={schemeCode}
              >
                <option value="">
                  {loadingSchemes
                    ? "Loading schemes…"
                    : fundHouse
                      ? "Choose a scheme and plan"
                      : "Choose a fund house first"}
                </option>
                {fallbackScheme && (
                  <option value="saved">
                    {optionLabel(fallbackScheme)}
                  </option>
                )}
                {schemes.map((scheme) => (
                  <option key={scheme.schemeCode} value={String(scheme.schemeCode)}>
                    {optionLabel(scheme)}
                  </option>
                ))}
              </select>
              {loadingSchemes && <LoaderCircle aria-hidden="true" className="scheme-loader" size={15} />}
            </span>
          </label>

          {selectedScheme && (
            <div className="scheme-source-note">
              Selected {selectedScheme.plan} · {selectedScheme.option}
              {selectedScheme.navDate
                ? ` · AMFI NAV list date ${selectedScheme.navDate}`
                : " · saved scheme not found in current catalog"}
            </div>
          )}
          {catalogError && <p className="form-message" role="status">{catalogError}</p>}

          <div className="editor-fields-grid">
            <label>
              Category
              <select
                onChange={(event) => setCategory(event.target.value as FundCategory)}
                value={category}
              >
                {categoryOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <label>
              <span>
                {sipOpen
                  ? "Current monthly SIP amount (₹)"
                  : "Monthly SIP amount before closing (₹)"}{" "}
                <span aria-hidden="true" className="required-mark">*</span>
              </span>
              <input
                defaultValue={existing?.monthlySipAmount ?? 5000}
                min="1"
                name="monthlySipAmount"
                required
                step="1"
                type="number"
              />
            </label>
            <label>
              <span>SIP start date <span aria-hidden="true" className="required-mark">*</span></span>
              <input
                defaultValue={existing?.startDate ?? todayIso()}
                max={todayIso()}
                name="startDate"
                required
                type="date"
              />
            </label>
            <label className="sip-status-toggle">
              <input
                checked={sipOpen}
                onChange={(event) => setSipOpen(event.target.checked)}
                type="checkbox"
              />
              <span>
                <b>SIP is currently open</b>
                <small>Uncheck this if contributions have stopped.</small>
              </span>
            </label>
            {!sipOpen && (
              <label>
                <span>SIP close date <span aria-hidden="true" className="required-mark">*</span></span>
                <input
                  defaultValue={existing?.sipCloseDate ?? todayIso()}
                  max={todayIso()}
                  min={existing?.startDate ?? todayIso()}
                  name="sipCloseDate"
                  required
                  type="date"
                />
                <small className="field-help">
                  Estimated SIP history includes the close month.
                </small>
              </label>
            )}
          </div>

          <p className="holding-estimate-note">
            Fund house, scheme, plan, and category come from AMFI. Units, TER,
            benchmark, and exit-load details are not currently available from
            that catalog, so they are not guessed.
          </p>
          <p className="holding-estimate-note">
            Invested amount is estimated as the monthly SIP times the active
            months. Current value and units use historical NAV from mfapi.in,
            assuming the same amount was paid monthly; missed or stepped-up
            installments can differ. Verify against your statement.
          </p>
          {formError && <p className="form-message" role="alert">{formError}</p>}
          <div className="holding-editor-actions">
            <button className="button button-secondary" disabled={saving} onClick={onCancel} type="button">Cancel</button>
            <button className="button button-primary" disabled={!selectedScheme || saving} type="submit">
              {saving ? "Estimating values…" : existing ? "Save changes" : "Add to portfolio"} <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
