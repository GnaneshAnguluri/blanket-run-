import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  AlertCircle, ExternalLink, List, Map as MapIcon, MapPin,
  Phone, RefreshCw, Search, Shield,
} from "lucide-react";
import { fetchPublicCentres, type PublicCollectionCentre } from "../../api";
import { useI18n } from "../../i18n/context";
import { LANDING_COPY } from "../../i18n/landing";

type FilterMode = "all" | "mapped";
type MobileView = "map" | "list";

function validCoords(c: PublicCollectionCentre): c is PublicCollectionCentre & { lat: number; lng: number } {
  return (
    c.hasCoordinates === true &&
    typeof c.lat === "number" && typeof c.lng === "number" &&
    Number.isFinite(c.lat) && Number.isFinite(c.lng) &&
    c.lat >= -90 && c.lat <= 90 && c.lng >= -180 && c.lng <= 180
  );
}

function pinIcon(isSelected: boolean): L.DivIcon {
  const s = isSelected ? 28 : 22;
  return L.divIcon({ className: `lp-pin${isSelected ? " is-selected" : ""}`, html: "<span></span>", iconSize: [s, s], iconAnchor: [s / 2, s / 2] });
}

export function CentreLocator() {
  const { t } = useI18n();
  const [centres, setCentres] = useState<PublicCollectionCentre[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<MobileView>("list");

  const mapHostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const fittedRef = useRef<string>("");
  const mappedRef = useRef<(PublicCollectionCentre & { lat: number; lng: number })[]>([]);
  const selectedIdRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);
  const flyRafRef = useRef(0);

  selectedIdRef.current = selectedId;

  const fitToMapped = useCallback(() => {
    const map = mapRef.current;
    const list = mappedRef.current;
    if (!map) return;
    if (!list.length) { fittedRef.current = ""; return; }
    const size = map.getSize();
    if (size.x === 0 || size.y === 0) return;
    const fitKey = list.map((c) => c.id).join(",");
    if (fitKey === fittedRef.current) return;
    fittedRef.current = fitKey;
    if (list.length === 1) {
      map.setView([list[0].lat, list[0].lng], 14, { animate: false });
    } else {
      map.fitBounds(list.map((c) => [c.lat, c.lng] as L.LatLngTuple), { padding: [44, 44], maxZoom: 13 });
    }
  }, []);

  const loadCentres = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(false);
    try {
      const data = await fetchPublicCentres(controller.signal);
      if (reqId === reqIdRef.current && !controller.signal.aborted) {
        setCentres(Array.isArray(data) ? data : []);
      }
    } catch (e: unknown) {
      const aborted = controller.signal.aborted || (e instanceof Error && e.name === "AbortError");
      if (!aborted && reqId === reqIdRef.current) {
        setError(true);
        setCentres([]);
      }
    } finally {
      if (reqId === reqIdRef.current && !controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCentres();
    return () => {
      abortRef.current?.abort();
      cancelAnimationFrame(flyRafRef.current);
    };
  }, [loadCentres]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return centres.filter((c) => {
      if (filter === "mapped" && !validCoords(c)) return false;
      if (!q) return true;
      return [c.name, c.ward, c.address ?? ""].join(" ").toLowerCase().includes(q);
    });
  }, [centres, filter, query]);

  const mappedCentres = useMemo(() => filtered.filter(validCoords), [filtered]);
  mappedRef.current = mappedCentres;

  useEffect(() => {
    if (selectedId && !filtered.some((c) => c.id === selectedId)) setSelectedId(null);
  }, [filtered, selectedId]);

  useEffect(() => {
    if (!mapHostRef.current || mapRef.current) return;
    const map = L.map(mapHostRef.current, { zoomControl: false, scrollWheelZoom: false, zoomSnap: 1 })
      .setView([28.56, 77.21], 11);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
      maxZoom: 19,
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      const size = map.getSize();
      if (size.x > 0 && size.y > 0) fitToMapped();
    });
    ro.observe(mapHostRef.current);

    return () => {
      ro.disconnect();
      markersRef.current.clear();
      mapRef.current = null;
      layerRef.current = null;
      fittedRef.current = "";
      try { map.remove(); } catch { /* ignore teardown race */ }
    };
  }, [fitToMapped]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mobileView !== "map") return;
    const id = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
      fitToMapped();
    }, 60);
    return () => window.clearTimeout(id);
  }, [mobileView, fitToMapped]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    markersRef.current.clear();

    for (const c of mappedCentres) {
      const isSelected = c.id === selectedIdRef.current;
      const marker = L.marker([c.lat, c.lng], {
        title: c.name,
        icon: pinIcon(isSelected),
        zIndexOffset: isSelected ? 1000 : 0,
      });
      const tooltipEl = document.createElement("span");
      tooltipEl.textContent = c.name;
      marker.bindTooltip(tooltipEl, { direction: "top", offset: [0, -14] });
      marker.on("click", () => {
        setSelectedId(c.id);
        marker.openTooltip();
        const el = itemRefs.current.get(c.id);
        el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        el?.querySelector<HTMLButtonElement>(".lp-centre-select")?.focus({ preventScroll: true });
      });
      marker.addTo(layer);
      markersRef.current.set(c.id, marker);
    }
    fitToMapped();
  }, [mappedCentres, fitToMapped]);

  useEffect(() => {
    markersRef.current.forEach((marker, id) => {
      const isSelected = id === selectedId;
      marker.setIcon(pinIcon(isSelected));
      marker.setZIndexOffset(isSelected ? 1000 : 0);
    });
  }, [selectedId]);

  const handleSelectCentre = (c: PublicCollectionCentre) => {
    setSelectedId(c.id);
    if (!validCoords(c)) return;
    cancelAnimationFrame(flyRafRef.current);
    const isMobile = window.matchMedia("(max-width: 900px)").matches;
    if (isMobile && mobileView !== "map") {
      setMobileView("map");
      flyRafRef.current = requestAnimationFrame(() => {
        const map = mapRef.current;
        if (!map) return;
        map.invalidateSize({ animate: false });
        map.flyTo([c.lat, c.lng], 14, { duration: 0.45 });
      });
      return;
    }
    mapRef.current?.flyTo([c.lat, c.lng], 14, { duration: 0.45 });
  };

  return (
    <section id="centres" className="lp-section">
      <div className="lp-container">
        <div className="lp-section-head">
          <span className="lp-eyebrow">{t(...LANDING_COPY.locator.eyebrow)}</span>
          <h2>{t(...LANDING_COPY.locator.title)}</h2>
          <p>{t(...LANDING_COPY.locator.subtitle)}</p>
        </div>

        <div className="lp-locator-bar">
          <div className="search-input-wrap lp-locator-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(...LANDING_COPY.locator.searchPlaceholder)}
              aria-label={t(...LANDING_COPY.locator.searchPlaceholder)}
            />
          </div>

          <div className="tabs" role="group" aria-label={t("Centre filter", "केंद्र फ़िल्टर")}>
            {(["all", "mapped"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={filter === m} className={`tab${filter === m ? " active" : ""}`} onClick={() => setFilter(m)}>
                {t(...(m === "all" ? LANDING_COPY.locator.filterAll : LANDING_COPY.locator.filterMapped))}
              </button>
            ))}
          </div>

          <div className="tabs lp-mobile-toggle" role="group" aria-label={t("View mode", "दृश्य")}>
            <button type="button" className={`tab${mobileView === "list" ? " active" : ""}`} aria-pressed={mobileView === "list"} onClick={() => setMobileView("list")}>
              <List /> <span>{t(...LANDING_COPY.locator.viewList)}</span>
            </button>
            <button type="button" className={`tab${mobileView === "map" ? " active" : ""}`} aria-pressed={mobileView === "map"} onClick={() => setMobileView("map")}>
              <MapIcon /> <span>{t(...LANDING_COPY.locator.viewMap)}</span>
            </button>
          </div>
        </div>

        <div className={`lp-locator-grid view-${mobileView}`}>
          <div className="lp-map-shell">
            <div ref={mapHostRef} className="lp-map" role="region" aria-label={t("Active collection centres map", "सक्रिय संग्रह केंद्र मानचित्र")} />
            {!loading && error && (
              <div className="lp-map-empty" role="alert"><AlertCircle aria-hidden="true" /><span>{t(...LANDING_COPY.locator.error)}</span></div>
            )}
            {!loading && !error && mappedCentres.length === 0 && (
              <div className="lp-map-empty"><MapPin aria-hidden="true" /><span>{t(...LANDING_COPY.locator.empty)}</span></div>
            )}
          </div>

          <div className="lp-centre-panel">
            <div className="lp-centre-head">
              <strong>{t(...(filter === "mapped" ? LANDING_COPY.locator.filterMapped : LANDING_COPY.locator.filterAll))}</strong>
              {!loading && !error && <span className="count-pill">{filtered.length}</span>}
            </div>

            {loading ? (
              <div className="lp-centre-skeletons" role="status" aria-live="polite">
                <span className="lp-sr-status">{t(...LANDING_COPY.locator.loading)}</span>
                <div className="skeleton lp-skel-card" /><div className="skeleton lp-skel-card" /><div className="skeleton lp-skel-card" />
              </div>
            ) : error ? (
              <div className="lp-state-box is-error" role="alert">
                <AlertCircle aria-hidden="true" /><p>{t(...LANDING_COPY.locator.error)}</p>
                <button type="button" className="sm" onClick={() => void loadCentres()}><RefreshCw /> <span>{t(...LANDING_COPY.locator.retry)}</span></button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="lp-state-box">
                <MapPin aria-hidden="true" /><p>{t(...LANDING_COPY.locator.empty)}</p>
                {(query || filter !== "all") && (
                  <button type="button" className="sm" onClick={() => { setQuery(""); setFilter("all"); }}>{t("Clear filters", "फ़िल्टर हटाएँ")}</button>
                )}
              </div>
            ) : (
              <ul className="lp-centre-list">
                {filtered.map((c) => {
                  const hasMap = validCoords(c);
                  const isSelected = c.id === selectedId;
                  return (
                    <li key={c.id} ref={(el) => { if (el) itemRefs.current.set(c.id, el); else itemRefs.current.delete(c.id); }} className={`lp-centre-card${isSelected ? " is-selected" : ""}`}>
                      <button type="button" className="lp-centre-select" aria-pressed={isSelected} onClick={() => handleSelectCentre(c)}>
                        <div className="lp-centre-title-row">
                          <strong>{c.name}</strong>
                          <span className="chip active">{t(...LANDING_COPY.locator.activeBadge)}</span>
                        </div>
                        <span className="lp-centre-ward">{t(...LANDING_COPY.locator.locality)}: {c.ward}</span>
                        {c.address && <span className="lp-centre-addr">{c.address}</span>}
                        {c.contact && <span className="lp-centre-contact"><Phone aria-hidden="true" /><span>{t(...LANDING_COPY.locator.publicContact)}: {c.contact}</span></span>}
                      </button>
                      {hasMap ? (
                        <a href={`https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`} target="_blank" rel="noopener noreferrer" className="lp-directions-link">
                          <MapPin aria-hidden="true" /><span>{t(...LANDING_COPY.locator.directions)}</span><ExternalLink aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="lp-no-coords">{t(...LANDING_COPY.locator.noCoords)}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <p className="lp-privacy-note"><Shield aria-hidden="true" /><span>{t(...LANDING_COPY.locator.privacyNote)}</span></p>
      </div>
    </section>
  );
}
