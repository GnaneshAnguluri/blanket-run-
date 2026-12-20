import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { type AuditCategory, type State } from "../../packages/shared";
import { fetchAuditVerify } from "../api";
import { useI18n } from "../i18n/context";
import { EmptyState, FilterBar, SearchInput, StatusBadge } from "./Shared";

export function AuditView({ s }: { s: State }) {
  const { t, hi, statusName, formatLocaleDate } = useI18n();
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState<"all" | AuditCategory>("all");
  const [verify, setVerify] = useState<{
    errors: string[];
    version: number;
    checkedAt: number;
  } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const mountedRef = useRef(true);
  const reqIdRef = useRef(0);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const runVerify = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setVerifying(true);
    setVerifyError("");
    try {
      const res = await fetchAuditVerify();
      if (mountedRef.current && reqId === reqIdRef.current) setVerify(res);
    } catch (e: any) {
      if (mountedRef.current && reqId === reqIdRef.current) {
        setVerifyError(
          e?.message ||
            tRef.current("Could not verify ledger", "खाता सत्यापित नहीं किया जा सका"),
        );
      }
    } finally {
      if (mountedRef.current && reqId === reqIdRef.current) setVerifying(false);
    }
  }, []);

  useEffect(() => {
    void runVerify();
  }, [runVerify, s.version]);

  const filteredEvents = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const events = Array.isArray(s.events) ? s.events : [];
    return events.filter((x) => {
      const cat = x.category ?? "ops";
      if (category !== "all" && cat !== category) return false;
      if (!q) return true;
      return [x.id, x.user, x.detail, x.resource ?? "", x.reason ?? "", cat]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [s.events, filter, category]);

  function downloadSnapshot() {
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), verify, state: s },
      null,
      2,
    );
    const blob = new Blob([payload], { type: "application/json" });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = `blanket-run-audit-v${s.version}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  return (
    <div className="stack">
      <article>
        <div className="between">
          <div>
            <h2>
              <ShieldCheck />{" "}
              {verify
                ? verify.errors.length
                  ? hi
                    ? `${verify.errors.length} नियम त्रुटियाँ`
                    : `${verify.errors.length} invariant error(s)`
                  : t("All 6 checks passed", "सभी 6 जाँच सफल रहीं")
                : t("Integrity check", "अखंडता जाँच")}{" "}
              <span className="count-pill">v{verify?.version ?? s.version}</span>
            </h2>
            {verify && (
              <small className="mt-4 tabular">
                {t("Last verified", "अंतिम सत्यापन")}: {formatLocaleDate(verify.checkedAt, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                {verify.errors.length > 0 && ` · ${verify.errors.join(", ")}`}
              </small>
            )}
          </div>
          <div className="row">
            <button type="button" disabled={verifying} onClick={runVerify}>
              {verifying ? t("Verifying...", "सत्यापन जारी...") : t("Verify integrity", "अखंडता सत्यापित करें")}
            </button>
            <button type="button" onClick={downloadSnapshot}>
              <Download /> {t("Download snapshot", "स्नैपशॉट डाउनलोड करें")}
            </button>
          </div>
        </div>
        {verifyError && <div className="warning mt-12">{verifyError}</div>}
      </article>

      <article>
        <div className="panel-header">
          <h2>
            {t("Audit events", "ऑडिट घटनाएँ")} <span className="count-pill">{filteredEvents.length}</span>
          </h2>
          <div className="tabs" role="tablist" aria-label={t("Audit categories", "ऑडिट श्रेणियाँ")}>
            {(
              [
                ["all", t("All", "सभी")],
                ["ops", statusName("ops")],
                ["security", statusName("security")],
              ] as const
            ).map(([cat, lbl]) => (
              <button key={cat} type="button" role="tab" aria-selected={category === cat} className={category === cat ? "tab active" : "tab"} onClick={() => setCategory(cat)}>
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <FilterBar>
          <SearchInput value={filter} onChange={setFilter} placeholder={t("Search events, actor, or ID...", "घटनाएँ, कर्ता या ID खोजें...")} />
        </FilterBar>
        <div className="audit-list mt-12">
          {filteredEvents.map((x) => {
            const cat = x.category ?? "ops";
            return (
              <section className="op-item" key={x.id}>
                <div className="between">
                  <small className="tabular">
                    {formatLocaleDate(x.time, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {x.user}
                    {x.resource ? ` · ${x.resource}` : ""}
                  </small>
                  <StatusBadge label={statusName(cat)} tone={cat} />
                </div>
                <b>{x.detail}</b>
                {x.reason && <small>{t("Reason", "कारण")}: {x.reason}</small>}
              </section>
            );
          })}
        </div>
        {!filteredEvents.length && <div className="mt-12"><EmptyState title={t("No matching audit events", "कोई मेल खाने वाली ऑडिट घटना नहीं")} /></div>}
      </article>
    </div>
  );
}
