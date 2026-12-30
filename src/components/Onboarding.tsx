"use client";

import Link from "next/link";
import { useRef, useState, type ChangeEvent } from "react";
import {
  ArrowRight,
  BarChart3,
  FileUp,
  Leaf,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import HoldingEditor from "@/components/HoldingEditor";
import { parseBrokerCsv } from "@/lib/parsers/csvParser";
import type { SipHolding } from "@/types/portfolio";
import {
  readPortfolio,
  saveCompletedActions,
  savePortfolio,
  removeSampleHoldings,
  saveSelectedScenarios,
} from "@/lib/portfolioStore";

export default function Onboarding() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [showManual, setShowManual] = useState(false);
  const [message, setMessage] = useState("");

  function startPortfolio(holdings: SipHolding[]) {
    savePortfolio(holdings);
    saveCompletedActions([]);
    saveSelectedScenarios([]);
    window.location.assign("/dashboard");
  }

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setMessage("");
    try {
      const parsed = parseBrokerCsv(await file.text());
      if (parsed.valid.length === 0) {
        setMessage(
          parsed.errors.map((error) => `Row ${error.row}: ${error.reason}`).join(" "),
        );
        return;
      }
      savePortfolio(parsed.valid);
      saveCompletedActions([]);
      saveSelectedScenarios([]);
      if (parsed.errors.length) {
        setMessage(
          `${parsed.valid.length} holding(s) imported. ${parsed.errors.length} row(s) skipped: ${parsed.errors
            .map((error) => `Row ${error.row}: ${error.reason}`)
            .join(" ")}`,
        );
        window.setTimeout(() => window.location.assign("/dashboard"), 1500);
      } else {
        window.location.assign("/dashboard");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import this file.");
    } finally {
      event.target.value = "";
    }
  }

  function handleManualSave(holding: SipHolding) {
    try {
      const existing = removeSampleHoldings(readPortfolio() ?? []);
      const next = existing.some((item) => item.id === holding.id)
        ? existing.map((item) => item.id === holding.id ? holding : item)
        : [...existing, holding];
      startPortfolio(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save this holding.");
    }
  }

  return (
    <main className="landing-page">
      <header className="landing-nav">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark"><Leaf size={19} strokeWidth={2.5} /></span>
          <span>investwise<span className="brand-period">.</span></span>
        </Link>
        <div className="landing-nav-right">
          <span className="privacy-chip"><ShieldCheck size={14} /> Private by design</span>
          <Link className="text-link" href="/dashboard">Open portfolio <ArrowRight size={14} /></Link>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> YOUR PORTFOLIO, WITH CLARITY</div>
          <h1>Know what your<br /><span>SIPs are doing.</span></h1>
          <p className="hero-description">
            An independent portfolio checkup. Understand overlap, estimated costs,
            and the assumptions behind each result before deciding what to review.
          </p>
          <div className="hero-buttons">
            <button className="button button-primary button-large" onClick={() => fileInput.current?.click()}>
              <FileUp size={17} /> Import portfolio CSV
            </button>
            <input ref={fileInput} className="visually-hidden" type="file" accept=".csv,text/csv" onChange={handleUpload} />
          </div>
          <p className="import-format-note">CSV only for now. Broker and consolidated statement formats may need a specific importer.</p>
          <button className="manual-link" onClick={() => setShowManual((visible) => !visible)}>
            <Plus size={15} /> Or add a SIP manually
          </button>
          {message && <p className="form-message" role="status">{message}</p>}
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="hero-card hero-card-main">
            <div className="hero-card-top"><span className="mini-label">YOUR PORTFOLIO</span><span className="live-dot" /></div>
            <div className="hero-value">Your funds, clearly tracked.</div>
            <div className="hero-empty-chart"><BarChart3 size={28} /><span>Import your statement or add a SIP to get started.</span></div>
            <div className="hero-card-foot"><span>PRIVATE BY DESIGN</span><span>YOUR DATA ONLY</span></div>
          </div>
          <div className="hero-float hero-float-top"><span className="float-icon">↗</span><span><b>Your fund list</b><small>Added by you</small></span></div>
          <div className="hero-float hero-float-bottom"><span className="float-icon coin">₹</span><span><b>Your SIP details</b><small>Imported or added manually</small></span></div>
          <div className="hero-orb" />
        </div>
      </section>

      {showManual && (
        <HoldingEditor
          onCancel={() => setShowManual(false)}
          onSave={handleManualSave}
        />
      )}

      <section className="value-strip">
        <div><span className="value-icon"><BarChart3 size={19} /></span><span><b>See how insights are formed</b><small>Review the inputs, assumptions, and limitations.</small></span></div>
        <div><span className="value-icon value-icon-blue"><ShieldCheck size={19} /></span><span><b>Your data stays in this browser</b><small>No InvestWise account, cloud sync, or transactions.</small></span></div>
        <div><span className="value-icon value-icon-sand"><Sparkles size={18} /></span><span><b>Explore scenarios, not advice</b><small>Illustrative comparisons; you stay in control.</small></span></div>
      </section>
      <footer className="landing-footer">
        <span>investwise<span className="brand-period">.</span> <span className="footer-copy">© {new Date().getFullYear()}</span></span>
        <span className="disclaimer"><ShieldCheck size={14} /> Analytical diagnostic tool for educational purposes only. Not SEBI-registered investment advice.</span>
      </footer>
    </main>
  );
}
