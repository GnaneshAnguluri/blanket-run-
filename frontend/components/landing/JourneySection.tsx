import React, { Component, Suspense, lazy, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Building2,
  Check,
  CloudSnow,
  GitCompareArrows,
  HeartHandshake,
  MapPin,
  Package,
  ShieldCheck,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "../../i18n/context";
import { JOURNEY_STAGES, LANDING_COPY } from "../../i18n/landing";
import { ReliefJourneyFallback } from "./ReliefJourneyFallback";

const ReliefJourney3D = lazy(() => import("./ReliefJourney3D"));

const STAGE_ICONS: Record<number, LucideIcon> = {
  1: Package,
  2: Building2,
  3: ShieldCheck,
  4: Boxes,
  5: CloudSnow,
  6: GitCompareArrows,
  7: Truck,
  8: HeartHandshake,
};

type BoundaryProps = {
  fallback: React.ReactNode;
  children: React.ReactNode;
};

class JourneyErrorBoundary extends Component<BoundaryProps, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function JourneySection() {
  const { t } = useI18n();
  const [activeStage, setActiveStage] = useState<number>(1);
  const current = JOURNEY_STAGES.find((s) => s.id === activeStage) ?? JOURNEY_STAGES[0];
  const CurrentIcon = STAGE_ICONS[current.id] ?? Package;
  const progressPct = (current.id / JOURNEY_STAGES.length) * 100;

  const selectStage = (id: number) => {
    const clamped = Math.max(1, Math.min(JOURNEY_STAGES.length, id));
    setActiveStage(clamped);
  };

  const fallbackNode = (
    <ReliefJourneyFallback activeStage={activeStage} onSelectStage={selectStage} />
  );

  return (
    <section id="how-it-works" className="lp-section lp-section-alt">
      <div className="lp-container">
        <div className="lp-section-head">
          <span className="lp-eyebrow">{t(...LANDING_COPY.journey.eyebrow)}</span>
          <h2>{t(...LANDING_COPY.journey.title)}</h2>
          <p>{t(...LANDING_COPY.journey.subtitle)}</p>
        </div>

        <ol className="lp-stepper" aria-label={t(...LANDING_COPY.journey.title)}>
          {JOURNEY_STAGES.map((stage) => {
            const Icon = STAGE_ICONS[stage.id] ?? Package;
            const isActive = stage.id === activeStage;
            const isDone = stage.id < activeStage;
            return (
              <li
                key={stage.id}
                className={`lp-step${isActive ? " is-active" : ""}${isDone ? " is-done" : ""}`}
                style={{ ["--step-accent" as string]: stage.accent }}
              >
                <button
                  type="button"
                  aria-current={isActive ? "step" : undefined}
                  onClick={() => selectStage(stage.id)}
                >
                  <span className="lp-step-node" aria-hidden="true">
                    <Icon />
                  </span>
                  <span className="lp-step-meta">
                    <span className="lp-step-code">{stage.code}</span>
                    <span className="lp-step-label">{t(...stage.shortLabel)}</span>
                    <span className="lp-step-title-mobile">{t(...stage.title)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <div
          className="lp-stage-card"
          aria-live="polite"
          style={{ ["--step-accent" as string]: current.accent }}
        >
          <div className="lp-stage-head">
            <div className="lp-stage-identity">
              <span className="lp-stage-icon" aria-hidden="true">
                <CurrentIcon />
              </span>
              <div>
                <span className="lp-stage-kicker">
                  {t(...LANDING_COPY.journey.stagePrefix)} {current.code} / 08
                </span>
                <h3>{t(...current.title)}</h3>
              </div>
            </div>
            <div className="lp-stage-nav">
              <button
                type="button"
                className="sm"
                disabled={current.id <= 1}
                onClick={() => selectStage(current.id - 1)}
              >
                <ArrowLeft />
                <span>{t(...LANDING_COPY.journey.prev)}</span>
              </button>
              <button
                type="button"
                className="sm"
                disabled={current.id >= JOURNEY_STAGES.length}
                onClick={() => selectStage(current.id + 1)}
              >
                <span>{t(...LANDING_COPY.journey.next)}</span>
                <ArrowRight />
              </button>
            </div>
          </div>

          <div className="lp-stage-progress" aria-hidden="true">
            <i style={{ width: `${progressPct}%` }} />
          </div>

          <div className="lp-stage-body">
            <p>{t(...current.summary)}</p>
            <ul className="lp-stage-bullets">
              {current.bullets.map((bullet, idx) => (
                <li key={idx}>
                  <span className="lp-bullet-icon" aria-hidden="true">
                    <Check />
                  </span>
                  <span>{t(...bullet)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lp-stage-foot">
            <a href="#centres" className="lp-inline-cta">
              <MapPin />
              <span>{t(...LANDING_COPY.journey.findNearby)}</span>
              <ArrowRight />
            </a>
          </div>
        </div>

        <div className="lp-scene-wrap">
          <div className="lp-scene-head">
            <div>
              <span className="lp-eyebrow">{t(...LANDING_COPY.journey.sceneEyebrow)}</span>
              <h3>{t(...LANDING_COPY.journey.sceneTitle)}</h3>
              <p>{t(...LANDING_COPY.journey.sceneHint)}</p>
            </div>
            <span className="lp-stage-pill tabular">
              {t(...LANDING_COPY.journey.stagePrefix)} {current.code}: {t(...current.title)}
            </span>
          </div>
          <div className="lp-scene-frame">
            <JourneyErrorBoundary fallback={fallbackNode}>
              <Suspense fallback={fallbackNode}>
                <ReliefJourney3D activeStage={activeStage} onSelectStage={selectStage} />
              </Suspense>
            </JourneyErrorBoundary>
          </div>
        </div>
      </div>
    </section>
  );
}
