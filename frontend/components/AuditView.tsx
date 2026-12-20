import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { type AuditCategory, type State } from "../../packages/shared";
import { fetchAuditVerify } from "../api";
import { EmptyState, FilterBar, SearchInput, StatusBadge, formatDateTime } from "./Shared";

export function AuditView({ s }: { s: State }) {
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState<"all" | AuditCategory>("all");
  const [verify, setVerify] = useState<{
    errors: string[];
    version: number;
    checkedAt: number;
  } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState("");

  const runVerify = useCallback(async () => {
    setVerifying(true);
    setVerifyError("");
    try {
      setVerify(await fetchAuditVerify());
    } catch (e: any) {
      setVerifyError(e.message || "Could not verify ledger");
    } finally {
      setVerifying(false);
    }
  }, []);

  useEffect(() => {
    runVerify();
  }, [runVerify]);

  const filteredEvents = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return s.events.filter((x) => {
      const cat = x.category ?? "ops";
      if (category !== "all" && cat !== category) return false;
      if (!q) return true;
      return JSON.stringify(x).toLowerCase().includes(q);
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
    URL.revokeObjectURL(objectUrl);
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
                  ? `${verify.errors.length} invariant error(s)`
                  : "All 6 checks passed"
                : "Integrity check"}{" "}
              <span className="count-pill">v{verify?.version ?? s.version}</span>
            </h2>
            {verify && (
              <small className="mt-4 tabular">
                Last verified: {formatDateTime(verify.checkedAt)}
                {verify.errors.length > 0 && ` · ${verify.errors.join(", ")}`}
              </small>
            )}
          </div>
          <div className="row">
            <button type="button" disabled={verifying} onClick={runVerify}>
              {verifying ? "Verifying..." : "Verify integrity"}
            </button>
            <button type="button" onClick={downloadSnapshot}>
              <Download /> Download snapshot
            </button>
          </div>
        </div>
        {verifyError && <div className="warning mt-12">{verifyError}</div>}
      </article>

      <article>
        <div className="panel-header">
          <h2>
            Audit events <span className="count-pill">{filteredEvents.length}</span>
          </h2>
          <div className="tabs" role="tablist" aria-label="Audit categories">
            {(["all", "ops", "security"] as const).map((cat) => (
              <button key={cat} type="button" role="tab" aria-selected={category === cat} className={category === cat ? "tab active" : "tab"} onClick={() => setCategory(cat)}>
                {cat === "all" ? "All" : cat === "ops" ? "Ops" : "Security"}
              </button>
            ))}
          </div>
        </div>
        <FilterBar>
          <SearchInput value={filter} onChange={setFilter} placeholder="Search events, actor, or ID..." />
        </FilterBar>
        <div className="audit-list mt-12">
          {filteredEvents.map((x) => (
            <section className="op-item" key={x.id}>
              <div className="between">
                <small className="tabular">
                  {formatDateTime(x.time)} · {x.user}
                  {x.resource ? ` · ${x.resource}` : ""}
                </small>
                <StatusBadge label={x.category ?? "ops"} />
              </div>
              <b>{x.detail}</b>
              {x.reason && <small>Reason: {x.reason}</small>}
            </section>
          ))}
        </div>
        {!filteredEvents.length && <div className="mt-12"><EmptyState title="No matching audit events" /></div>}
      </article>
    </div>
  );
}
