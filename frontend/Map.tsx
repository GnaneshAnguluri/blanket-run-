import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { active, demand, type State } from "../packages/shared";

export default function WinterMap({ s }: { s: State }) {
  const div = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fittedCountRef = useRef(0);

  useEffect(() => {
    if (!div.current) return;
    const map = L.map(div.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      zoomSnap: 0.25,
    }).setView([28.55, 77.22], 12);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      fittedCountRef.current = 0;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const siteMap = new Map(s.sites.map((x) => [x.id, x]));
    const pos = (id: string): L.LatLngTuple | null => {
      const x = siteMap.get(id);
      if (!x || !Number.isFinite(x.lat) || !Number.isFinite(x.lng)) return null;
      return [x.lat, x.lng];
    };

    if (s.sites.length > 0 && fittedCountRef.current !== s.sites.length) {
      const coords = s.sites
        .map((x) => pos(x.id))
        .filter((p): p is L.LatLngTuple => p !== null);
      if (coords.length > 0) {
        map.fitBounds(coords, { padding: [44, 38], maxZoom: 14 });
        fittedCountRef.current = s.sites.length;
      }
    }

    for (const c of s.claims.filter(active)) {
      const lot = s.lots.find((x) => x.id === c.lot);
      const need = s.needs.find((x) => x.id === c.need);
      if (!lot || !need) continue;
      const a = pos(lot.site);
      const b = pos(need.site);
      if (!a || !b) continue;
      L.polyline([a, b], {
        color: c.surplus ? "#ff8860" : "#5fe1c0",
        weight: 3,
        dashArray: "6 7",
      }).addTo(layer);
    }

    const sitesWithPos = s.sites
      .map((x) => ({ x, point: pos(x.id) }))
      .filter((entry): entry is { x: (typeof s.sites)[number]; point: L.LatLngTuple } => entry.point !== null);

    // Offset tooltips for closely spaced sites so labels don't overlap neighboring markers.
    for (let i = 0; i < sitesWithPos.length; i++) {
      const { x, point } = sitesWithPos[i];
      const status = x.status ?? "active";
      const isPoint = x.kind === "point";
      const urgent = s.needs.some(
        (n) =>
          n.site === x.id &&
          n.priority === "Critical" &&
          demand(s, n).gap > 0,
      );
      const classes = [
        "marker",
        isPoint ? "point" : urgent ? "urgent" : "home",
        status === "inactive" ? "site-inactive" : "",
        status === "archived" ? "site-archived" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const label = document.createElement("span");
      const nameEl = document.createElement("b");
      nameEl.textContent = x.name;
      label.appendChild(nameEl);
      if (status !== "active") {
        const badge = document.createElement("em");
        badge.className = "map-status";
        badge.textContent =
          status === "archived" ? " Archived" : " Inactive";
        label.appendChild(badge);
      }

      const direction: L.Direction =
        x.name.includes("Green Park")
          ? "top"
          : x.name.includes("Hauz Khas")
            ? "left"
            : i % 2 === 0
              ? "bottom"
              : "right";
      const offset: L.PointExpression =
        direction === "top"
          ? [0, -14]
          : direction === "left"
            ? [-16, 0]
            : direction === "right"
              ? [16, 0]
              : [0, 12];

      L.marker(point, {
        title: status === "active" ? x.name : `${x.name} (${status})`,
        icon: L.divIcon({
          className: classes,
          html: isPoint ? "&#9670;" : "&#8962;",
          iconSize: [28, 28],
        }),
      })
        .bindTooltip(label, {
          permanent: true,
          direction,
          offset,
        })
        .addTo(layer);
    }
  }, [s.sites, s.claims, s.needs, s.lots]);

  return <div ref={div} className="map" />;
}
