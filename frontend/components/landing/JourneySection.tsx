import React from "react";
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
  Pause,
  Play,
  ShieldCheck,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "../../i18n/context";
import { JOURNEY_STAGES, LANDING_COPY } from "../../i18n/landing";
import { ReliefJourneyFallback } from "./ReliefJourneyFallback";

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

export function JourneySection({
  activeStage,
  autoPlay,
  onSelectStage,
  onToggleAutoPlay,
}: {
  activeStage: number;
  autoPlay: boolean;
  onSelectStage: (stageId: number, manual?: boolean) => void;
  onToggleAutoPlay: () => void;
}) {
  const { t } = useI18n();
  const current = JOURNEY_STAGES.find((s) => s.id === activeStage) ?? JOURNEY_STAGES[0];
  const CurrentIcon = STAGE_ICONS[current.id] ?? Package;
  const progressPct = (current.id / JOURNEY_STAGES.length) * 100;

  const stepBy = (delta: number) => {
    const next = ((current.id - 1 + delta + JOURNEY_STAGES.length) % JOURNEY_STAGES.length) + 1;
    onSelectStage(next, true);
  };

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
                  onClick={() => onSelectStage(stage.id, true)}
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
                className={`sm lp-autoplay-btn${autoPlay ? " is-playing" : ""}`}
                aria-pressed={autoPlay}
                onClick={onToggleAutoPlay}
              >
                {autoPlay ? <Pause /> : <Play />}
                <span>{autoPlay ? t("Pause cycle", "रोकें") : t("Auto-play", "स्वतः चलें")}</span>
              </button>
              <button type="button" className="sm" onClick={() => stepBy(-1)}>
                <ArrowLeft />
                <span>{t(...LANDING_COPY.journey.prev)}</span>
              </button>
              <button type="button" className="sm" onClick={() => stepBy(1)}>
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
            <a href="#home" className="lp-inline-cta">
              <span>{t("Focus in 3D view", "3D दृश्य में देखें")}</span>
              <ArrowRight />
            </a>
          </div>
        </div>

        <div className="lp-scene-wrap">
          <div className="lp-scene-head">
            <div>
              <span className="lp-eyebrow">{t("Connected overview", "संबद्ध अवलोकन")}</span>
              <h3>{t("Full eight-stage relief map", "संपूर्ण आठ-चरणीय राहत मानचित्र")}</h3>
              <p>{t("Select any station below to jump straight to that stage in the cycle and 3D diorama above.", "चक्र और ऊपर दिए गए 3D दृश्य में सीधे उस चरण पर जाने के लिए नीचे किसी भी स्टेशन को चुनें।")}</p>
            </div>
            <span className="lp-stage-pill tabular">
              {t(...LANDING_COPY.journey.stagePrefix)} {current.code}: {t(...current.title)}
            </span>
          </div>
          <div className="lp-scene-frame">
            <ReliefJourneyFallback
              activeStage={activeStage}
              onSelectStage={(id) => onSelectStage(id, true)}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
