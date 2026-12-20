import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "../../i18n/context";
import { JOURNEY_STAGES, LANDING_COPY } from "../../i18n/landing";

export type ReliefJourneyProps = { activeStage: number; onSelectStage: (stageId: number) => void };

const STATIONS = [
  { id: 1, x: 138, y: 296 }, { id: 2, x: 186, y: 188 }, { id: 3, x: 306, y: 128 }, { id: 4, x: 460, y: 108 },
  { id: 5, x: 614, y: 128 }, { id: 6, x: 734, y: 188 }, { id: 7, x: 782, y: 296 }, { id: 8, x: 610, y: 368 },
] as const;

const PATH_D =
  "M 138 296 C 128 242, 148 206, 186 188 C 228 164, 260 142, 306 128 C 360 112, 408 106, 460 108 C 512 106, 562 112, 614 128 C 660 142, 694 162, 734 188 C 772 214, 796 250, 782 296 C 768 342, 696 364, 610 368";

const PARCELS = [
  { x: 162, y: 236, c: "#C2410C" }, { x: 244, y: 158, c: "#0369A1" }, { x: 382, y: 112, c: "#B45309" },
  { x: 538, y: 112, c: "#15803D" }, { x: 676, y: 156, c: "#7C3AED" }, { x: 774, y: 242, c: "#C2410C" }, { x: 706, y: 350, c: "#15803D" },
];

const TREES = [
  { x: 94, y: 222, s: 0.9 }, { x: 256, y: 258, s: 0.85 }, { x: 392, y: 214, s: 0.78 },
  { x: 544, y: 228, s: 0.82 }, { x: 830, y: 228, s: 0.92 }, { x: 432, y: 344, s: 0.86 },
];

function IsoBox({ w, d, h, top, left, right, x = 0, y = 0 }: {
  w: number; d: number; h: number; top: string; left: string; right: string; x?: number; y?: number;
}) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <polygon points={`0,${-h} ${w},${-h - d} 0,${-h - d * 2} ${-w},${-h - d}`} fill={top} />
      <polygon points={`${-w},${-h - d} 0,${-h} 0,0 ${-w},${-d}`} fill={left} />
      <polygon points={`0,${-h} ${w},${-h - d} ${w},${-d} 0,0`} fill={right} />
    </g>
  );
}

function StationArt({ id }: { id: number }) {
  switch (id) {
    case 1:
      return (
        <g>
          <IsoBox w={18} d={9} h={16} top="#F6EFE6" left="#E5D6C5" right="#D3C0AB" y={6} />
          <polygon points="-22,-18 0,-36 22,-18 0,-6" fill="#C2410C" />
          <polygon points="-22,-18 0,-6 0,-11 -18,-20" fill="#9A3412" />
          <rect x="-4" y="-6" width="8" height="10" rx="1" fill="#7C2D12" />
          <IsoBox w={7} d={3.5} h={3} top="#FDBA74" left="#C2410C" right="#9A3412" x={17} y={10} />
          <IsoBox w={6} d={3} h={3} top="#BAE6FD" left="#0369A1" right="#075985" x={17} y={7} />
        </g>
      );
    case 2:
      return (
        <g>
          <IsoBox w={22} d={11} h={4} top="#E2E8F0" left="#CBD5E1" right="#94A3B8" y={8} />
          <line x1="-15" y1="2" x2="-15" y2="-18" stroke="#64748B" strokeWidth="2.5" />
          <line x1="15" y1="2" x2="15" y2="-18" stroke="#64748B" strokeWidth="2.5" />
          <line x1="0" y1="8" x2="0" y2="-12" stroke="#475569" strokeWidth="2.5" />
          <polygon points="-24,-18 0,-31 24,-18 0,-7" fill="#0284C7" />
          <polygon points="-24,-18 0,-7 0,-11 -24,-22" fill="#0369A1" />
          <IsoBox w={11} d={5.5} h={7} top="#F5E6D3" left="#C89F74" right="#A87F54" y={3} />
        </g>
      );
    case 3:
      return (
        <g>
          <IsoBox w={21} d={10} h={4} top="#F59E0B" left="#B45309" right="#92400E" y={1} />
          <line x1="-14" y1="0" x2="-14" y2="10" stroke="#78350F" strokeWidth="2.5" />
          <line x1="14" y1="0" x2="14" y2="10" stroke="#78350F" strokeWidth="2.5" />
          <IsoBox w={5} d={2.5} h={7} top="#86EFAC" left="#15803D" right="#166534" x={-10} y={-8} />
          <IsoBox w={5} d={2.5} h={6} top="#FDE68A" left="#D97706" right="#B45309" x={0} y={-3} />
          <IsoBox w={5} d={2.5} h={5} top="#CBD5E1" left="#64748B" right="#475569" x={10} y={-8} />
        </g>
      );
    case 4:
      return (
        <g>
          <IsoBox w={22} d={11} h={3} top="#DCFCE7" left="#86EFAC" right="#4ADE80" y={8} />
          <IsoBox w={8} d={4} h={16} top="#16A34A" left="#15803D" right="#166534" x={-9} y={2} />
          <IsoBox w={8} d={4} h={20} top="#22C55E" left="#15803D" right="#14532D" x={9} y={4} />
          <IsoBox w={5} d={2.5} h={4} top="#FDBA74" left="#EA580C" right="#C2410C" x={-9} y={-14} />
          <IsoBox w={5} d={2.5} h={4} top="#BAE6FD" left="#0284C7" right="#0369A1" x={9} y={-16} />
        </g>
      );
    case 5:
      return (
        <g>
          <IsoBox w={19} d={9.5} h={14} top="#E0F2FE" left="#BAE6FD" right="#7DD3FC" y={6} />
          <polygon points="-21,-15 0,-29 21,-15 0,-5" fill="#0369A1" />
          <polygon points="0,-48 6,-39 0,-30 -6,-39" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="1.2" />
          <circle cx="0" cy="-39" r="9" fill="#38BDF8" fillOpacity="0.16" />
        </g>
      );
    case 6:
      return (
        <g>
          <IsoBox w={16} d={8} h={16} top="#EDE9FE" left="#DDD6FE" right="#C4B5FD" y={6} />
          <IsoBox w={19} d={9.5} h={4} top="#8B5CF6" left="#7C3AED" right="#5B21B6" y={-10} />
          <line x1="0" y1="-21" x2="0" y2="-36" stroke="#6D28D9" strokeWidth="2.4" />
          <circle cx="0" cy="-38" r="5" fill="#A78BFA" />
          <circle cx="0" cy="-38" r="10" fill="none" stroke="#8B5CF6" strokeWidth="1.4" opacity="0.55" />
        </g>
      );
    case 7:
      return (
        <g transform="translate(0, 4)">
          <IsoBox w={17} d={8.5} h={12} top="#FFFFFF" left="#E5E7EB" right="#CBD5E1" x={-4} y={0} />
          <IsoBox w={9} d={5} h={8} top="#FB923C" left="#C2410C" right="#9A3412" x={11} y={4} />
          <circle cx="-11" cy="5" r="4" fill="#1F2937" />
          <circle cx="8" cy="9" r="4" fill="#1F2937" />
          <rect x="-12" y="-11" width="12" height="3.5" rx="1" fill="#C2410C" transform="skewY(25)" />
        </g>
      );
    default:
      return (
        <g>
          <IsoBox w={20} d={10} h={18} top="#F7EFE2" left="#E5D5BE" right="#CDB89A" y={7} />
          <polygon points="-24,-18 0,-36 24,-18 0,-6" fill="#15803D" />
          <polygon points="-24,-18 0,-6 0,-11 -20,-20" fill="#166534" />
          <rect x="-12" y="-10" width="7" height="7" rx="1" fill="#FCD34D" />
          <rect x="4" y="-10" width="7" height="7" rx="1" fill="#FCD34D" />
          <rect x="-3" y="-2" width="7" height="10" rx="1" fill="#78350F" />
          <ellipse cx="0" cy="4" rx="28" ry="12" fill="#F59E0B" fillOpacity="0.14" />
        </g>
      );
  }
}

const navBtnStyle: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 4, padding: "7px 12px",
  borderRadius: "var(--radius-md)", border: "1px solid var(--border-strong)",
  background: "var(--surface)", color: "var(--text)", fontSize: "var(--text-xs)", fontWeight: 600, cursor: "pointer",
};

export function ReliefJourneyFallback({ activeStage, onSelectStage }: ReliefJourneyProps) {
  const { t } = useI18n();
  const [hovered, setHovered] = useState<number | null>(null);
  const current = JOURNEY_STAGES.find((s) => s.id === activeStage) ?? JOURNEY_STAGES[0];
  const step = (delta: number) =>
    onSelectStage(((activeStage - 1 + delta + JOURNEY_STAGES.length) % JOURNEY_STAGES.length) + 1);

  return (
    <div
      style={{
        display: "flex", flexDirection: "column", gap: 14, background: "var(--surface)",
        border: "1px solid var(--border)", borderRadius: "var(--radius-xl)", padding: 16, boxShadow: "var(--shadow-sm)",
      }}
    >
      <div style={{ position: "relative", borderRadius: "var(--radius-lg)", background: "var(--surface-subtle)", border: "1px solid var(--border)", overflow: "hidden" }}>
        <svg
          viewBox="0 0 920 468"
          role="img"
          aria-label={t(LANDING_COPY.journey.sceneTitle[0], LANDING_COPY.journey.sceneTitle[1])}
          style={{ width: "100%", height: "auto", display: "block" }}
        >
          <defs>
            <linearGradient id="br-deck-top" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--surface)" />
              <stop offset="100%" stopColor="var(--surface-hover)" />
            </linearGradient>
          </defs>
          <path d="M 460 56 L 868 232 Q 892 244 868 258 L 460 442 Q 440 452 420 442 L 52 258 Q 28 244 52 232 Z" fill="rgba(33,29,26,0.14)" transform="translate(0,14)" />
          <path d="M 460 48 L 866 226 Q 888 238 866 252 L 460 434 Q 440 444 420 434 L 54 252 Q 32 238 54 226 Z" fill="var(--border-strong)" />
          <path d="M 460 48 L 866 226 Q 888 238 866 252 L 460 422 Q 440 432 420 422 L 54 252 Q 32 238 54 226 Z" fill="url(#br-deck-top)" stroke="var(--border)" strokeWidth="1.5" />

          <ellipse cx="460" cy="252" rx="92" ry="44" fill="none" stroke="var(--border)" strokeDasharray="4 5" strokeWidth="1.5" />
          <text x="460" y="249" textAnchor="middle" fill="var(--text-muted)" fontSize="11" fontWeight="700" letterSpacing="1.6">
            {t("BLANKET RUN", "ब्लैंकेट रन")}
          </text>
          <text x="460" y="266" textAnchor="middle" fill="var(--text-secondary)" fontSize="10.5">
            {t("8-Stage Relief Cycle", "8-चरणीय राहत चक्र")}
          </text>

          <path d={PATH_D} fill="none" stroke="var(--border-strong)" strokeWidth="26" strokeLinecap="round" opacity="0.55" />
          <path d={PATH_D} fill="none" stroke="var(--primary-border)" strokeWidth="18" strokeLinecap="round" opacity="0.45" />
          <path d={PATH_D} fill="none" stroke="#C2410C" strokeWidth="2.4" strokeDasharray="7 8" strokeLinecap="round" opacity="0.7" />

          {PARCELS.map((p, i) => (
            <rect key={i} x={p.x - 5} y={p.y - 4} width="10" height="8" rx="2" fill={p.c} stroke="#fff" strokeWidth="1" />
          ))}
          {TREES.map((tr, i) => (
            <g key={i} transform={`translate(${tr.x},${tr.y}) scale(${tr.s})`} opacity="0.78">
              <ellipse cx="0" cy="4" rx="10" ry="4" fill="rgba(21,128,61,0.16)" />
              <rect x="-2" y="-4" width="4" height="7" fill="#78350F" />
              <polygon points="0,-24 -10,-4 10,-4" fill="#166534" />
              <polygon points="0,-29 -7,-12 7,-12" fill="#15803D" />
            </g>
          ))}

          {STATIONS.map((pos) => {
            const stage = JOURNEY_STAGES.find((s) => s.id === pos.id)!;
            const selected = stage.id === activeStage;
            const isHover = hovered === stage.id;
            const lift = selected ? -6 : isHover ? -3 : 0;
            return (
              <g
                key={stage.id}
                transform={`translate(${pos.x}, ${pos.y})`}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={`${t(LANDING_COPY.journey.stagePrefix[0], LANDING_COPY.journey.stagePrefix[1])} ${stage.code}: ${t(stage.title[0], stage.title[1])}`}
                onClick={() => onSelectStage(stage.id)}
                onMouseEnter={() => setHovered(stage.id)}
                onMouseLeave={() => setHovered(null)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectStage(stage.id); } }}
                style={{ cursor: "pointer", outline: "none" }}
              >
                <ellipse cx="0" cy="10" rx={selected ? 42 : 34} ry={selected ? 21 : 17} fill={stage.accent} opacity={selected ? 0.22 : isHover ? 0.14 : 0.08} />
                {selected && <ellipse cx="0" cy="10" rx="41" ry="20" fill="none" stroke={stage.accent} strokeWidth="2.6" />}
                <ellipse cx="0" cy="10" rx="28" ry="13" fill="var(--surface)" stroke={selected || isHover ? stage.accent : "var(--border-strong)"} strokeWidth={selected ? 2.2 : 1.3} />
                <g transform={`translate(0, ${lift})`}><StationArt id={stage.id} /></g>
                <g transform="translate(0, 34)">
                  <rect x="-46" y="-11" width="92" height="22" rx="11" fill={selected ? stage.accent : "var(--surface)"} stroke={selected ? stage.accent : "var(--border-strong)"} strokeWidth="1.2" />
                  <text x="0" y="3.5" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={selected ? "#FFFFFF" : "var(--text)"}>
                    {`${stage.code} · ${t(stage.shortLabel[0], stage.shortLabel[1])}`}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>

      <div
        aria-live="polite"
        style={{
          display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12,
          padding: "12px 14px", borderRadius: "var(--radius-lg)", background: "var(--surface-subtle)",
          border: "1px solid var(--border)", borderLeft: `4px solid ${current.accent}`,
        }}
      >
        <div style={{ flex: "1 1 280px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
            <span style={{ padding: "2px 8px", borderRadius: "var(--radius-full)", background: current.accent, color: "#FFFFFF", fontSize: "var(--text-xs)", fontWeight: 700 }}>
              {`${t(LANDING_COPY.journey.stagePrefix[0], LANDING_COPY.journey.stagePrefix[1])} ${current.code}`}
            </span>
            <strong style={{ color: "var(--text)", fontSize: "var(--text-md)" }}>{t(current.title[0], current.title[1])}</strong>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", lineHeight: 1.45 }}>
            {t(current.summary[0], current.summary[1])}
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button type="button" onClick={() => step(-1)} style={navBtnStyle} aria-label={t(LANDING_COPY.journey.prev[0], LANDING_COPY.journey.prev[1])}>
            <ChevronLeft size={14} aria-hidden="true" /><span>{t("Prev", "पिछला")}</span>
          </button>
          <button type="button" onClick={() => step(1)} style={navBtnStyle} aria-label={t(LANDING_COPY.journey.next[0], LANDING_COPY.journey.next[1])}>
            <span>{t("Next", "अगला")}</span><ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <small style={{ color: "var(--text-muted)", fontSize: "var(--text-xs)" }}>
        {t(LANDING_COPY.journey.fallbackNote[0], LANDING_COPY.journey.fallbackNote[1])}
      </small>
    </div>
  );
}

export default ReliefJourneyFallback;
