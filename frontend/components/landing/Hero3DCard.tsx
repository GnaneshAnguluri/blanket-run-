import React, { Component, Suspense, lazy } from "react";
import { ArrowRight, Building2, Compass, HeartHandshake, House, Pause, Play } from "lucide-react";
import { useI18n } from "../../i18n/context";
import { ReliefJourneyFallback } from "./ReliefJourneyFallback";

const ReliefJourney3D = lazy(() => import("./ReliefJourney3D"));

class Hero3DErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() { return this.state.hasError ? this.props.fallback : this.props.children; }
}

export function Hero3DCard({
  activeStage,
  autoPlay,
  onSelectStage,
  onToggleAutoPlay,
  onHoverChange,
}: {
  activeStage: number;
  autoPlay: boolean;
  onSelectStage: (stageId: number, manual?: boolean) => void;
  onToggleAutoPlay: () => void;
  onHoverChange: (hovered: boolean) => void;
}) {
  const { t } = useI18n();
  const fallback = (
    <ReliefJourneyFallback
      activeStage={activeStage}
      onSelectStage={(id) => onSelectStage(id, true)}
    />
  );

  return (
    <div
      className="lp-hero-visual"
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
    >
      <div className="lp-weave-card lp-hero-3d-card">
        <div className="between" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className="lp-3d-chip lp-3d-chip-inline">
            <Compass aria-hidden="true" />
            <span>{t("3D Relief Journey", "3D राहत यात्रा")}</span>
          </span>
          <button
            type="button"
            className={`sm lp-autoplay-btn${autoPlay ? " is-playing" : ""}`}
            aria-pressed={autoPlay}
            onClick={onToggleAutoPlay}
          >
            {autoPlay ? <Pause /> : <Play />}
            <span>{autoPlay ? t("Pause", "रोकें") : t("Auto-play", "स्वतः चलें")}</span>
          </button>
        </div>

        <Hero3DErrorBoundary fallback={fallback}>
          <Suspense fallback={fallback}>
            <ReliefJourney3D
              compact
              activeStage={activeStage}
              onSelectStage={(id) => onSelectStage(id, true)}
            />
          </Suspense>
        </Hero3DErrorBoundary>

        <div className="lp-node-strip">
          <a href="#mission" className="lp-node">
            <HeartHandshake />
            <span>{t("Community", "समुदाय")}</span>
          </a>
          <ArrowRight className="lp-node-arrow" aria-hidden="true" />
          <a href="#centres" className="lp-node is-hub">
            <Building2 />
            <span>{t("Centre", "केंद्र")}</span>
          </a>
          <ArrowRight className="lp-node-arrow" aria-hidden="true" />
          <a href="#how-it-works" className="lp-node is-shelter">
            <House />
            <span>{t("Shelter", "आश्रय")}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
