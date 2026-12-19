import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { active, demand, type State, site } from "../packages/shared";
export default function WinterMap({ s }: { s: State }) {
  const div = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const map = L.map(div.current!, {
      zoomControl: false,
      scrollWheelZoom: false,
      zoomSnap: 0.25,
    }).setView([28.55, 77.22], 12);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    const pos = (id: string): L.LatLngTuple => {
      const x = site(s, id);
      return [x.lat, x.lng];
    };
    if (s.sites.length)
      map.fitBounds(
        s.sites.map((x) => pos(x.id)),
        { padding: [44, 38], maxZoom: 14 },
      );
    for (const c of s.claims.filter(active)) {
      const a = pos(s.lots.find((x) => x.id === c.lot)!.site),
        b = pos(s.needs.find((x) => x.id === c.need)!.site);
      L.polyline([a, b], {
        color: c.surplus ? "#ff8860" : "#5fe1c0",
        weight: 3,
        dashArray: "6 7",
      }).addTo(map);
    }
    for (const x of s.sites) {
      const point = x.kind === "point",
        urgent = s.needs.some(
          (n) =>
            n.site === x.id && n.priority === "Critical" && demand(s, n).gap,
        );
      const label = document.createElement("b");
      label.textContent = x.name;
      L.marker(pos(x.id), {
        title: x.name,
        icon: L.divIcon({
          className: "marker " + (point ? "point" : urgent ? "urgent" : "home"),
          html: point ? "◆" : "⌂",
          iconSize: [28, 28],
        }),
      })
        .bindTooltip(label, {
          permanent: true,
          direction: "bottom",
          offset: [0, 11],
        })
        .addTo(map);
    }
    return () => {
      map.remove();
    };
  }, [s.version]);
  return <div ref={div} className="map" />;
}
