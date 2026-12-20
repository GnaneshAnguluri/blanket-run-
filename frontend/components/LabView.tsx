import React, { useState } from "react";
import { type State, audit, matches } from "../../packages/shared";
import { api } from "../api";

export function LabView() {
  const [report, setReport] = useState("");
  const [busy, setBusy] = useState(false);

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
      if (!m) throw new Error("No initial matched bundle available for lab test");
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
              (e.status || "ERR") +
              " · " +
              Math.round(performance.now() - start) +
              "ms"
            );
          }
        }),
      );
      s = await snapshot();
      const c = s.claims.find((x) => x.user.startsWith("Runner"));
      if (!c) throw new Error("No winning claim found");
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
      if (!target) throw new Error("No alternate need found for reroute");
      await act("reroute", { need: target.n.id }, c.user);
      setReport(
        result.filter((x) => x.startsWith("201")).length +
          " successful · " +
          result.filter((x) => x.startsWith("409")).length +
          " conflicts\n" +
          changed.surplus +
          " units redirected · " +
          audit(s).length +
          " audit errors\n\n" +
          result.join("\n"),
      );
    } catch (e: any) {
      setReport(e.message || "Lab run failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article>
      <h2>Concurrent claim test</h2>
      <small className="mt-4">
        Race for one isolated bundle, then reduce demand mid-route and split the
        delivery. Local administrator sandbox only.
      </small>
      <div className="row mt-12">
        {[2, 5, 10, 20].map((n) => (
          <button key={n} type="button" disabled={busy} onClick={() => run(n)}>
            {n} volunteers
          </button>
        ))}
      </div>
      <pre className="mt-12">{busy ? "Running..." : report || "Select a volunteer count to run the test."}</pre>
    </article>
  );
}
