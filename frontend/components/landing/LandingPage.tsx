import React from "react";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  CloudSnow,
  Compass,
  HeartHandshake,
  House,
  KeyRound,
  Layers,
  LogIn,
  MapPin,
  ScrollText,
  ShieldCheck,
  Snowflake,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "../../i18n/context";
import { LANDING_COPY } from "../../i18n/landing";
import { CentreLocator } from "./CentreLocator";
import { JourneySection } from "./JourneySection";
import { LandingNav } from "./LandingNav";
import "./landing.css";

const MISSION_ICONS: readonly LucideIcon[] = [
  HeartHandshake,
  Layers,
  Users,
  CheckCircle2,
];

const IMPACT_ICONS: readonly LucideIcon[] = [
  ShieldCheck,
  CloudSnow,
  ClipboardCheck,
  ScrollText,
];

type RoleCard = {
  key: "admin" | "coordinator" | "point_manager" | "shelter_staff" | "volunteer";
  icon: LucideIcon;
  desc: [string, string];
};

const ROLE_CARDS: readonly RoleCard[] = [
  {
    key: "admin",
    icon: ShieldCheck,
    desc: [
      "Manages organisation access, site records, and full operational oversight.",
      "संगठन पहुँच, स्थल रिकॉर्ड और पूर्ण संचालन निगरानी का प्रबंधन।",
    ],
  },
  {
    key: "coordinator",
    icon: Compass,
    desc: [
      "Reviews shortages, weather context, and approves distribution proposals.",
      "कमी और मौसम संदर्भ की समीक्षा कर वितरण प्रस्तावों को स्वीकृति देते हैं।",
    ],
  },
  {
    key: "point_manager",
    icon: Building2,
    desc: [
      "Receives contributions, inspects condition, and maintains hub inventory.",
      "योगदान प्राप्त कर स्थिति सत्यापित करते हैं और केंद्र का भंडार संभालते हैं।",
    ],
  },
  {
    key: "shelter_staff",
    icon: House,
    desc: [
      "Logs shelter requests, occupancy, and verifies delivery via handover PIN.",
      "आश्रय अनुरोध व उपस्थिति दर्ज कर पिन द्वारा सुपुर्दगी की पुष्टि करते हैं।",
    ],
  },
  {
    key: "volunteer",
    icon: Truck,
    desc: [
      "Claims approved tasks, confirms pickup counts, and completes deliveries.",
      "स्वीकृत कार्य लेकर पिकअप मात्रा पुष्ट करते हैं और सुरक्षित वितरण करते हैं।",
    ],
  },
];

export function LandingPage({ onOpenAuth }: { onOpenAuth: () => void }) {
  const { t, roleName } = useI18n();

  return (
    <div className="lp-root">
      <LandingNav onOpenAuth={onOpenAuth} />

      <main>
        <section id="home" className="lp-hero">
          <div className="lp-container">
            <div className="lp-hero-grid">
              <div className="lp-hero-copy">
                <span className="lp-eyebrow">
                  <Snowflake aria-hidden="true" />
                  <span>{t(...LANDING_COPY.hero.eyebrow)}</span>
                </span>
                <h1>{t(...LANDING_COPY.hero.headline)}</h1>
                <p className="lp-hero-lead">{t(...LANDING_COPY.hero.desc)}</p>

                <div className="lp-hero-ctas">
                  <a href="#centres" className="lp-btn primary">
                    <MapPin aria-hidden="true" />
                    <span>{t(...LANDING_COPY.hero.ctaFind)}</span>
                  </a>
                  <a href="#how-it-works" className="lp-btn secondary">
                    <Compass aria-hidden="true" />
                    <span>{t(...LANDING_COPY.hero.ctaJourney)}</span>
                  </a>
                  <button type="button" className="lp-btn outline" onClick={onOpenAuth}>
                    <LogIn aria-hidden="true" />
                    <span>{t(...LANDING_COPY.hero.ctaPlatform)}</span>
                  </button>
                </div>
              </div>

              <div className="lp-hero-visual" aria-hidden="true">
                <div className="lp-weave-card">
                  <svg className="lp-weave-svg" viewBox="0 0 360 300" fill="none">
                    <defs>
                      <radialGradient id="lpWarmGlow" cx="50%" cy="46%" r="54%">
                        <stop offset="0%" stopColor="currentColor" stopOpacity="0.24" />
                        <stop offset="65%" stopColor="currentColor" stopOpacity="0.06" />
                        <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                      </radialGradient>
                    </defs>
                    <rect width="360" height="300" rx="20" fill="url(#lpWarmGlow)" />
                    <circle cx="180" cy="144" r="112" stroke="currentColor" strokeOpacity="0.16" strokeDasharray="4 8" />
                    <circle cx="180" cy="144" r="78" stroke="currentColor" strokeOpacity="0.24" />
                    <path d="M98 112L180 68L262 112V194L180 238L98 194Z" fill="var(--surface)" fillOpacity="0.72" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.5" />
                    <path d="M98 112L180 156L262 112M180 156V238" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1.5" />
                    <path d="M126 144L180 114L234 144L180 174Z" fill="var(--primary)" fillOpacity="0.18" stroke="var(--primary)" strokeWidth="1.5" />
                    <path d="M142 162L180 183L218 162M142 178L180 199L218 178" stroke="var(--primary)" strokeOpacity="0.72" strokeWidth="2.5" strokeLinecap="round" />
                  </svg>

                  <div className="lp-node-strip">
                    <span className="lp-node">
                      <HeartHandshake />
                      <span>{t("Community", "समुदाय")}</span>
                    </span>
                    <ArrowRight className="lp-node-arrow" />
                    <span className="lp-node is-hub">
                      <Building2 />
                      <span>{t("Centre", "केंद्र")}</span>
                    </span>
                    <ArrowRight className="lp-node-arrow" />
                    <span className="lp-node is-shelter">
                      <House />
                      <span>{t("Shelter", "आश्रय")}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="lp-pillars">
              <div className="lp-pillar">
                <span className="lp-pillar-icon tone-primary" aria-hidden="true">
                  <MapPin />
                </span>
                <div>
                  <h3>{t(...LANDING_COPY.hero.pillar1Title)}</h3>
                  <p>{t(...LANDING_COPY.hero.pillar1Desc)}</p>
                </div>
              </div>
              <div className="lp-pillar">
                <span className="lp-pillar-icon tone-warning" aria-hidden="true">
                  <ShieldCheck />
                </span>
                <div>
                  <h3>{t(...LANDING_COPY.hero.pillar2Title)}</h3>
                  <p>{t(...LANDING_COPY.hero.pillar2Desc)}</p>
                </div>
              </div>
              <div className="lp-pillar">
                <span className="lp-pillar-icon tone-success" aria-hidden="true">
                  <KeyRound />
                </span>
                <div>
                  <h3>{t(...LANDING_COPY.hero.pillar3Title)}</h3>
                  <p>{t(...LANDING_COPY.hero.pillar3Desc)}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="mission" className="lp-section">
          <div className="lp-container">
            <div className="lp-section-head">
              <span className="lp-eyebrow">{t(...LANDING_COPY.mission.eyebrow)}</span>
              <h2>{t(...LANDING_COPY.mission.title)}</h2>
              <p>{t(...LANDING_COPY.mission.lead)}</p>
            </div>
            <div className="lp-mission-grid">
              {LANDING_COPY.mission.cards.map((card, idx) => {
                const Icon = MISSION_ICONS[idx] ?? HeartHandshake;
                return (
                  <div key={idx} className="lp-mission-card">
                    <span className="lp-card-icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <h3>{t(...card.title)}</h3>
                    <p>{t(...card.desc)}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <JourneySection />

        <CentreLocator />

        <section id="impact" className="lp-section lp-section-alt">
          <div className="lp-container">
            <div className="lp-impact-panel">
              <div className="lp-impact-copy">
                <span className="lp-eyebrow">{t(...LANDING_COPY.impact.eyebrow)}</span>
                <h2>{t(...LANDING_COPY.impact.title)}</h2>
                <p>{t(...LANDING_COPY.impact.lead)}</p>
              </div>
              <ul className="lp-impact-list">
                {LANDING_COPY.impact.items.map((item, idx) => {
                  const Icon = IMPACT_ICONS[idx] ?? ShieldCheck;
                  return (
                    <li key={idx}>
                      <span className="lp-impact-icon" aria-hidden="true">
                        <Icon />
                      </span>
                      <span>{t(...item)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>

        <section id="about" className="lp-section">
          <div className="lp-container">
            <div className="lp-section-head">
              <span className="lp-eyebrow">{t(...LANDING_COPY.about.eyebrow)}</span>
              <h2>{t(...LANDING_COPY.about.title)}</h2>
              <p>{t(...LANDING_COPY.about.body)}</p>
            </div>

            <h3 className="lp-roles-heading">{t(...LANDING_COPY.about.rolesTitle)}</h3>
            <div className="lp-roles-grid">
              {ROLE_CARDS.map((role) => {
                const Icon = role.icon;
                return (
                  <div key={role.key} className="lp-role-card">
                    <span className="lp-role-icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <strong>{roleName(role.key)}</strong>
                    <p>{t(...role.desc)}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <div className="lp-footer-brand">
            <span className="lp-brand-mark sm" aria-hidden="true">
              <Snowflake />
            </span>
            <div>
              <strong>{t(...LANDING_COPY.about.footerCopy)}</strong>
              <div className="lp-footer-links">
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t(...LANDING_COPY.about.mapAttribution)}
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="https://open-meteo.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t(...LANDING_COPY.about.weatherAttribution)}
                </a>
              </div>
            </div>
          </div>
          <button type="button" className="sm" onClick={onOpenAuth}>
            <LogIn />
            <span>{t(...LANDING_COPY.nav.login)}</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
