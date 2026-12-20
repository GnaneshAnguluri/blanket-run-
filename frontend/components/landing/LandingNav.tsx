import React, { useEffect, useRef, useState } from "react";
import { LogIn, Menu, Snowflake, X } from "lucide-react";
import { useI18n } from "../../i18n/context";
import { LANDING_COPY } from "../../i18n/landing";
import { ThemeToggleButton } from "../ui/ThemeToggle";
import { useTheme } from "../ui/useTheme";

type NavItem = { id: string; label: [string, string] };

const NAV_ITEMS: readonly NavItem[] = [
  { id: "home", label: LANDING_COPY.nav.home },
  { id: "mission", label: LANDING_COPY.nav.mission },
  { id: "how-it-works", label: LANDING_COPY.nav.howItWorks },
  { id: "centres", label: LANDING_COPY.nav.centres },
  { id: "impact", label: LANDING_COPY.nav.impact },
  { id: "about", label: LANDING_COPY.nav.about },
];

export function LandingNav({ onOpenAuth }: { onOpenAuth: () => void }) {
  const { lang, setLang, t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeId, setActiveId] = useState("home");
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const firstDrawerLinkRef = useRef<HTMLAnchorElement>(null);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    const sections = NAV_ITEMS.map((item) => document.getElementById(item.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (!sections.length || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setActiveId(visible.target.id);
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: [0.1, 0.35, 0.6] },
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      if (restoreFocusRef.current) {
        restoreFocusRef.current = false;
        menuBtnRef.current?.focus();
      }
      return;
    }
    const raf = requestAnimationFrame(() => firstDrawerLinkRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        restoreFocusRef.current = true;
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const jumpTo = (id: string) => {
    restoreFocusRef.current = false;
    setMenuOpen(false);
    setActiveId(id);
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      history.replaceState(null, "", `#${id}`);
    }
  };

  return (
    <header className="lp-nav">
      <div className="lp-container lp-nav-inner">
        <a
          href="#home"
          className="lp-brand"
          onClick={(e) => {
            e.preventDefault();
            jumpTo("home");
          }}
        >
          <span className="lp-brand-mark" aria-hidden="true">
            <Snowflake />
          </span>
          <span className="lp-brand-text">
            <strong>{t(...LANDING_COPY.brand)}</strong>
            <small>{t(...LANDING_COPY.brandSub)}</small>
          </span>
        </a>

        <nav className="lp-nav-links" aria-label={t("Primary navigation", "मुख्य नेविगेशन")}>
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={`lp-nav-link${activeId === item.id ? " is-active" : ""}`}
              aria-current={activeId === item.id ? "true" : undefined}
              onClick={(e) => {
                e.preventDefault();
                jumpTo(item.id);
              }}
            >
              {t(...item.label)}
            </a>
          ))}
        </nav>

        <div className="lp-nav-actions">
          <div
            className="lp-lang-toggle"
            role="group"
            aria-label={t("Language selection", "भाषा चयन")}
          >
            <button
              type="button"
              className={lang === "en" ? "is-active" : ""}
              aria-pressed={lang === "en"}
              onClick={() => setLang("en")}
            >
              EN
            </button>
            <button
              type="button"
              className={lang === "hi" ? "is-active" : ""}
              aria-pressed={lang === "hi"}
              onClick={() => setLang("hi")}
            >
              हिन्दी
            </button>
          </div>

          <ThemeToggleButton
            theme={theme}
            onToggle={toggleTheme}
            compact
            className="lp-icon-btn"
            labelLight={t("Light mode", "लाइट मोड")}
            labelDark={t("Dark mode", "डार्क मोड")}
          />

          <button type="button" className="primary lp-login-btn" onClick={onOpenAuth}>
            <LogIn />
            <span>{t(...LANDING_COPY.nav.login)}</span>
          </button>

          <button
            ref={menuBtnRef}
            type="button"
            className="lp-icon-btn lp-menu-btn"
            aria-expanded={menuOpen}
            aria-controls="lp-mobile-drawer"
            aria-label={
              menuOpen ? t(...LANDING_COPY.nav.closeMenu) : t(...LANDING_COPY.nav.openMenu)
            }
            onClick={() =>
              setMenuOpen((prev) => {
                if (prev) restoreFocusRef.current = true;
                return !prev;
              })
            }
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="lp-mobile-drawer" className="lp-drawer">
          <div className="lp-container lp-drawer-inner">
            <nav aria-label={t("Mobile navigation", "मोबाइल नेविगेशन")}>
              {NAV_ITEMS.map((item, idx) => (
                <a
                  key={item.id}
                  ref={idx === 0 ? firstDrawerLinkRef : undefined}
                  href={`#${item.id}`}
                  className={`lp-drawer-link${activeId === item.id ? " is-active" : ""}`}
                  onClick={(e) => {
                    e.preventDefault();
                    jumpTo(item.id);
                  }}
                >
                  {t(...item.label)}
                </a>
              ))}
            </nav>
            <div className="lp-drawer-controls">
              <div className="lp-lang-toggle" role="group" aria-label={t("Language", "भाषा")}>
                <button
                  type="button"
                  className={lang === "en" ? "is-active" : ""}
                  aria-pressed={lang === "en"}
                  onClick={() => setLang("en")}
                >
                  EN
                </button>
                <button
                  type="button"
                  className={lang === "hi" ? "is-active" : ""}
                  aria-pressed={lang === "hi"}
                  onClick={() => setLang("hi")}
                >
                  हिन्दी
                </button>
              </div>
              <ThemeToggleButton
                theme={theme}
                onToggle={toggleTheme}
                compact
                className="lp-icon-btn"
              />
            </div>
            <button
              type="button"
              className="primary lp-drawer-login"
              onClick={() => {
                restoreFocusRef.current = false;
                setMenuOpen(false);
                onOpenAuth();
              }}
            >
              <LogIn />
              <span>{t(...LANDING_COPY.nav.login)}</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
