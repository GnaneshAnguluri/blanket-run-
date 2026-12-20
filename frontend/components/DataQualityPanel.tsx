import React, { useMemo } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { type PrincipalRole, type State, active, isActiveLot, isActiveSite } from "../../packages/shared";
import type { OrgWeatherSummary } from "../../packages/weather-types";
import { useI18n } from "../i18n/context";
import { StatusBadge } from "./Shared";
import { weatherStatusDescription } from "./ui/labels";

type QualityIssue = {
  id: string;
  entity: string;
  problem: string;
  severity: "Critical" | "High" | "Normal";
  actionLabel: string;
  route: string;
};

/**
 * Computes real data-quality and operational alert checks from live state
 * and weather summary. Never invents records or marks missing data as zero.
 */
export function DataQualityPanel({
  s,
  weatherSummary,
  onNavigate,
  role,
}: {
  s: State;
  weatherSummary: OrgWeatherSummary | null;
  onNavigate: (key: string) => void;
  role?: PrincipalRole;
}) {
  const { t, hi, lang } = useI18n();
  const canOpenSites = role === "admin" || role === "coordinator";
  const canOpenRoute = role === "admin" || role === "coordinator" || role === "volunteer";
  const canOpenIntake = role === "admin" || role === "coordinator" || role === "point_manager";

  const issues = useMemo<QualityIssue[]>(() => {
    const out: QualityIssue[] = [];
    const sites = Array.isArray(s.sites) ? s.sites : [];
    const lots = Array.isArray(s.lots) ? s.lots : [];
    const claims = Array.isArray(s.claims) ? s.claims : [];
    for (const st of sites) {
      if (!isActiveSite(st)) continue;
      const validCoords =
        typeof st.lat === "number" &&
        typeof st.lng === "number" &&
        Number.isFinite(st.lat) &&
        Number.isFinite(st.lng) &&
        st.lat >= -90 &&
        st.lat <= 90 &&
        st.lng >= -180 &&
        st.lng <= 180;
      if (!validCoords) {
        out.push({
          id: `coords-${st.id}`,
          entity: st.name,
          problem: t(
            "Missing or invalid coordinates.",
            "निर्देशांक अनुपलब्ध या अमान्य हैं।",
          ),
          severity: "Critical",
          actionLabel: canOpenSites ? t("Update site", "स्थल अद्यतन करें") : "",
          route: "sites",
        });
      }
      if (st.kind === "shelter" && st.occupancy == null) {
        out.push({
          id: `occ-${st.id}`,
          entity: st.name,
          problem: t(
            "Shelter occupancy has not been recorded.",
            "आश्रय स्थल की उपस्थिति दर्ज नहीं की गई है।",
          ),
          severity: "High",
          actionLabel: canOpenSites ? t("Record occupancy", "उपस्थिति दर्ज करें") : "",
          route: "sites",
        });
      }
    }

    for (const v of weatherSummary?.shelters ?? []) {
      if (v.weather.freshness !== "fresh") {
        out.push({
          id: `wx-${v.siteId}`,
          entity: v.siteName,
          problem: weatherStatusDescription(
            v.weather.freshness,
            v.weather.providerStatus,
            lang,
          ),
          severity: v.weather.freshness === "invalid" ? "Critical" : "High",
          actionLabel: t("Open Weather", "मौसम खोलें"),
          route: "weather",
        });
      }
    }

    const washCount = lots.filter(
      (l) => isActiveLot(l) && l.condition === "Needs wash",
    ).length;
    if (washCount > 0) {
      out.push({
        id: "lots-wash",
        entity: hi ? `${washCount} बैच` : `${washCount} ${washCount === 1 ? "lot" : "lots"}`,
        problem: t(
          "Stock awaiting cleaning before dispatch.",
          "वितरण से पहले भंडार धुलाई की प्रतीक्षा में है।",
        ),
        severity: "Normal",
        actionLabel: canOpenIntake ? t("Review Intake", "संग्रह जांचें") : "",
        route: "intake",
      });
    }

    const surplusClaims = claims.filter((c) => active(c) && c.surplus > 0);
    if (surplusClaims.length > 0) {
      out.push({
        id: "claims-surplus",
        entity: hi
          ? `${surplusClaims.length} फेरे`
          : `${surplusClaims.length} ${surplusClaims.length === 1 ? "run" : "runs"}`,
        problem: t(
          "Surplus items require redirection.",
          "अतिरिक्त वस्तुओं को पुनः निर्देशित करना आवश्यक है।",
        ),
        severity: "Critical",
        actionLabel: canOpenRoute ? t("Open route", "मार्ग खोलें") : "",
        route: "route",
      });
    }

    return out;
  }, [s, weatherSummary, canOpenSites, canOpenRoute, canOpenIntake, hi, lang, t]);

  return (
    <article className="stack-sm">
      <div className="between">
        <h2>
          {t("Data quality & alert centre", "डेटा गुणवत्ता व अलर्ट केंद्र")}{" "}
          <span className="count-pill">{issues.length}</span>
        </h2>
      </div>
      {issues.length === 0 ? (
        <div className="notice row">
          <CheckCircle2 aria-hidden="true" />
          <span>
            {t(
              "No data quality warnings or urgent alerts detected.",
              "कोई डेटा गुणवत्ता चेतावनी या आवश्यक अलर्ट नहीं मिला।",
            )}
          </span>
        </div>
      ) : (
        <div className="stack-sm">
          {issues.slice(0, 8).map((item) => (
            <div className="op-item" key={item.id}>
              <div className="between">
                <div className="row">
                  <AlertTriangle aria-hidden="true" style={{ color: "var(--warning)" }} />
                  <b>{item.entity}</b>
                  <StatusBadge label={item.severity} />
                </div>
                {item.actionLabel && (
                  <button
                    type="button"
                    className="sm"
                    onClick={() => onNavigate(item.route)}
                  >
                    {item.actionLabel}
                  </button>
                )}
              </div>
              <small>{item.problem}</small>
            </div>
          ))}
          {issues.length > 8 && (
            <small className="mt-4">
              {hi ? `${issues.length} में से 8 दिखाए जा रहे हैं` : `Showing 8 of ${issues.length}`}
            </small>
          )}
        </div>
      )}
    </article>
  );
}
