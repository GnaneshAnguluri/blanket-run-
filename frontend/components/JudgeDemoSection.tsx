import { ArrowRight } from "lucide-react";
import type { Role } from "../../packages/shared";
import { useI18n } from "../i18n/context";

const DEMO_ROLES: { role: Role; en: string; hi: string }[] = [
  { role: "volunteer", en: "Volunteer", hi: "स्वयंसेवक" },
  { role: "shelter_staff", en: "Shelter staff", hi: "आश्रय स्टाफ" },
  { role: "point_manager", en: "Point manager", hi: "केंद्र प्रबंधक" },
  { role: "coordinator", en: "Coordinator", hi: "समन्वयक" },
  { role: "admin", en: "Admin", hi: "प्रशासक" },
];

export function JudgeDemoSection({
  busy,
  onSelectRole,
}: {
  busy: boolean;
  onSelectRole: (role: Role) => void;
}) {
  const { t } = useI18n();
  return (
    <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
      <small style={{ textAlign: "center", fontWeight: 600 }}>
        {t("Judge Demo — choose a role", "जज डेमो — भूमिका चुनें")}
      </small>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 6,
        }}
      >
        {DEMO_ROLES.map(({ role, en, hi }) => (
          <button
            key={role}
            type="button"
            className="sm"
            disabled={busy}
            style={
              role === "admin"
                ? { gridColumn: "1 / -1" }
                : undefined
            }
            onClick={() => onSelectRole(role)}
          >
            {t(en, hi)} <ArrowRight />
          </button>
        ))}
      </div>
      <small style={{ textAlign: "center" }}>
        {t(
          "Real Cognito roles sharing the live demo#south_delhi sandbox.",
          "लाइव demo#south_delhi सैंडबॉक्स में वास्तविक कॉग्निटो भूमिकाएँ।",
        )}
      </small>
    </div>
  );
}
