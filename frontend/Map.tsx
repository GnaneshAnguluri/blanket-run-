import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  active,
  demand,
  effectiveNeedPriority,
  type Site,
  type State,
} from "../packages/shared";
import type {
  ShelterWeatherRecord,
  WeatherConfig,
} from "../packages/weather-types";
import { useWeatherContext } from "./components/weather/weatherContext";

export type MapFilter = "all" | "critical" | "hubs" | "runs";

export default function WinterMap({
  s,
  tall,
  filter = "all",
  onSelectSite,
  weatherMap: weatherMapProp,
  weatherConfig: weatherConfigProp,
}: {
  s: State;
  tall?: boolean;
  filter?: MapFilter;
  onSelectSite?: (site: Site) => void;
  weatherMap?: Record<string, ShelterWeatherRecord>;
  weatherConfig?: WeatherConfig;
}) {
  const wx = useWeatherContext();
  const weatherMap = weatherMapProp ?? wx.weatherMap;
  const weatherConfig = weatherConfigProp ?? wx.weatherConfig;
  const div = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fittedSigRef = useRef("");
  const selectRef = useRef(onSelectSite);
  selectRef.current = onSelectSite;

  useEffect(() => {
    if (!div.current) return;
    const map = L.map(div.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      zoomSnap: 1,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    }).setView([28.55, 77.22], 12);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      keepBuffer: 4,
      updateWhenIdle: false,
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;

    let raf = 0;
    const resize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const m = mapRef.current;
        if (!m) return;
        try {
          m.stop();
          m.invalidateSize({ animate: false, pan: false });
          tiles.redraw();
        } catch {
          // Ignore transient resize errors while unmounting
        }
      });
    };
    const ro = new ResizeObserver(resize);
    ro.observe(div.current);
    const t1 = window.setTimeout(resize, 220);
    const t2 = window.setTimeout(resize, 420);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro.disconnect();
      mapRef.current = null;
      layerRef.current = null;
      fittedSigRef.current = "";
      try {
        map.stop();
        map.remove();
      } catch {
        // Ignore teardown race during unmount
      }
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const sites = s.sites ?? [];
    const claims = s.claims ?? [];
    const lots = s.lots ?? [];
    const needs = s.needs ?? [];
    const siteMap = new Map(sites.map((x) => [x.id, x]));
    const pos = (id: string): L.LatLngTuple | null => {
      const x = siteMap.get(id);
      if (!x || !Number.isFinite(x.lat) || !Number.isFinite(x.lng)) return null;
      return [x.lat, x.lng];
    };

    const coords = sites
      .map((x) => pos(x.id))
      .filter((p): p is L.LatLngTuple => p !== null);
    const coordSig = coords.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join("|");
    if (coords.length > 0 && fittedSigRef.current !== coordSig) {
      map.fitBounds(coords, {
        paddingTopLeft: [64, 42],
        paddingBottomRight: [64, 46],
        maxZoom: 13,
      });
      fittedSigRef.current = coordSig;
    }

    const activeClaims = claims.filter(active);
    const activeSiteIds = new Set<string>();
    for (const c of activeClaims) {
      const lot = lots.find((x) => x.id === c.lot);
      const need = needs.find((x) => x.id === c.need);
      if (lot) activeSiteIds.add(lot.site);
      if (need) activeSiteIds.add(need.site);
    }

    const isCriticalNeed = (n: (typeof needs)[number]) =>
      effectiveNeedPriority(s, n, weatherMap, weatherConfig) === "Critical" &&
      demand(s, n).gap > 0;

    if (filter === "all" || filter === "runs" || filter === "critical") {
      for (const c of activeClaims) {
        const lot = lots.find((x) => x.id === c.lot);
        const need = needs.find((x) => x.id === c.need);
        if (!lot || !need) continue;
        if (filter === "critical" && !isCriticalNeed(need)) continue;
        const a = pos(lot.site);
        const b = pos(need.site);
        if (!a || !b) continue;
        L.polyline([a, b], {
          color: c.surplus ? "#C2410C" : "#0369A1",
          weight: c.surplus ? 3.5 : 2.8,
          dashArray: c.surplus ? "6 6" : "5 6",
          opacity: 0.9,
        }).addTo(layer);
      }
    }

    const sitesWithPos = sites
      .map((x) => ({ x, point: pos(x.id) }))
      .filter(
        (entry): entry is { x: Site; point: L.LatLngTuple } =>
          entry.point !== null,
      )
      .filter(({ x }) => {
        if (filter === "hubs") return x.kind === "point";
        if (filter === "runs") return activeSiteIds.has(x.id);
        if (filter === "critical") {
          return x.kind === "point" || needs.some((n) => n.site === x.id && isCriticalNeed(n));
        }
        return true;
      });

    const centerLat =
      sitesWithPos.reduce((sum, entry) => sum + entry.point[0], 0) /
      Math.max(1, sitesWithPos.length);
    const centerLng =
      sitesWithPos.reduce((sum, entry) => sum + entry.point[1], 0) /
      Math.max(1, sitesWithPos.length);

    for (let i = 0; i < sitesWithPos.length; i++) {
      const { x, point } = sitesWithPos[i];
      const status = x.status ?? "active";
      const isPoint = x.kind === "point";
      const urgent = needs.some((n) => n.site === x.id && isCriticalNeed(n));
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
        badge.textContent = status === "archived" ? " · Archived" : " · Inactive";
        label.appendChild(badge);
      }

      const dLat = point[0] - centerLat;
      const dLng = point[1] - centerLng;
      const direction: L.Direction =
        Math.abs(dLng) > Math.abs(dLat) * 1.1
          ? dLng < 0
            ? "left"
            : "right"
          : dLat >= 0
            ? "top"
            : "bottom";
      const offset: L.PointExpression =
        direction === "top"
          ? [0, -14]
          : direction === "bottom"
            ? [0, 12]
            : direction === "left"
              ? [-16, 0]
              : [16, 0];

      const marker = L.marker(point, {
        title: status === "active" ? x.name : `${x.name} (${status})`,
        icon: L.divIcon({
          className: classes,
          html: isPoint ? "H" : "S",
          iconSize: [28, 28],
        }),
      }).bindTooltip(label, {
        permanent: true,
        direction,
        offset,
      });
      marker.on("click", () => {
        selectRef.current?.(x);
      });
      marker.addTo(layer);
    }
  }, [s.sites, s.claims, s.needs, s.lots, s.low, weatherMap, weatherConfig, filter]);

  return (
    <div
      ref={div}
      className={`map${tall ? " map-tall" : ""}`}
      role="region"
      aria-label="Shelter and collection point dispatch map"
    />
  );
}
