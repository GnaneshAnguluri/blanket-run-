import React, { useEffect, useRef, useState } from "react";
import { type State, audit, matches } from "../../packages/shared";
import { api } from "../api";
import { useI18n } from "../i18n/context";

export function LabView() {
  const { t, hi } = useI18n();
  const [report, setReport] = useState("");
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  async function run(n: number) {
    setBusy(true);
    try {
      const room = "lab-" + crypto.randomUUID();
      const send = (body?: Record<string, unknown>, who = "Karthik") =>
        api<{ state: State }>(
          body?.op === "claim"
            ? "/api/claims"
            : body
              ? "/api/action"
              : "/api/dashboard",
          body,
          crypto.randomUUID(),
          room,
          who,
        );
      const snapshot = async (): Promise<State> =>
        (await send(undefined, "Karthik")).state;
      let s = await snapshot();
      const m = matches(s, "Lab")[0];
      if (!m) {
        throw new Error(
          t(
            "No initial matched bundle available for lab test",
            "लैब परीक्षण के लिए कोई प्रारंभिक मेल खाता बंडल उपलब्ध नहीं है",
          ),
        );
      }
      const result = await Promise.all(
        Array.from({ length: n }, async (_, i) => {
          const start = performance.now();
          try {
            await send(
              { op: "claim", lot: m.l.id, need: m.n.id, version: s.version },
              "Runner" + i,
            );
            return "201 · " + Math.round(performance.now() - start) + "ms";
          } catch (e: any) {
            return (
              (e?.status || "ERR") +
              " · " +
              Math.round(performance.now() - start) +
              "ms"
            );
          }
        }),
      );
      s = await snapshot();
      const c = s.claims.find((x) => x.user.startsWith("Runner"));
      if (!c) throw new Error(t("No winning claim found", "कोई सफल दावा नहीं मिला"));
      const act = async (
        op: string,
        data: Record<string, unknown> = {},
        actor = c.user,
      ) => {
        await send({ op, claim: c.id, version: s.version, ...data }, actor);
        s = await snapshot();
      };
      await act("pickup", { qty: c.qty }, c.user);
      await act("transit", {}, c.user);
      await act(
        "edit",
        { need: c.need, qty: 4, priority: "Critical", open: true },
        "Karthik",
      );
      const changed = s.claims.find((x) => x.id === c.id)!;
      const target = matches(s, c.user, changed)[0];
      if (!target) {
        throw new Error(
          t(
            "No alternate need found for reroute",
            "पुनर्निर्देशन के लिए कोई वैकल्पिक अनुरोध नहीं मिला",
          ),
        );
      }
      await act("reroute", { need: target.n.id }, c.user);
      const okCount = result.filter((x) => x.startsWith("201")).length;
      const conflictCount = result.filter((x) => x.startsWith("409")).length;
      const auditErrs = audit(s).length;
      if (mountedRef.current) {
        setReport(
          hi
            ? `${okCount} सफल · ${conflictCount} टकराव\n${changed.surplus} इकाइयाँ पुनर्निर्देशित · ${auditErrs} ऑडिट त्रुटियाँ\n\n${result.join("\n")}`
            : `${okCount} successful · ${conflictCount} conflicts\n${changed.surplus} units redirected · ${auditErrs} audit errors\n\n${result.join("\n")}`,
        );
      }
    } catch (e: any) {
      if (mountedRef.current) {
        setReport(e?.message || t("Lab run failed", "लैब परीक्षण विफल रहा"));
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  return (
    <article>
      <h2>{t("Concurrent claim test", "समवर्ती दावा परीक्षण")}</h2>
      <small className="mt-4">
        {t(
          "Race for one isolated bundle, then reduce demand mid-route and split the delivery. Local administrator sandbox only.",
          "एक अलग बंडल के लिए प्रतिस्पर्धा करें, फिर मार्ग में मांग कम करके डिलीवरी बाँटें। केवल स्थानीय प्रशासक सैंडबॉक्स।",
        )}
      </small>
      <div className="row mt-12">
        {[2, 5, 10, 20].map((n) => (
          <button key={n} type="button" disabled={busy} onClick={() => run(n)}>
            {hi ? `${n} स्वयंसेवक` : `${n} volunteers`}
          </button>
        ))}
      </div>
      <pre className="mt-12">
        {busy
          ? t("Running...", "चल रहा है...")
          : report || t("Select a volunteer count to run the test.", "परीक्षण चलाने के लिए स्वयंसेवकों की संख्या चुनें।")}
      </pre>
    </article>
  );
}
