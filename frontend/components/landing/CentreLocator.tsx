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
    Number.isFinite(c.lat) && Number.isFinite(c.lng)
  );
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
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const fittedRef = useRef<string>("");

  const loadCentres = useCallback(async (signal?: { cancelled: boolean }) => {
    setLoading(true);
    setError(false);
    try {
      const data = await fetchPublicCentres();
      if (!signal?.cancelled) setCentres(data);
    } catch {
      if (!signal?.cancelled) {
        setError(true);
        setCentres([]);
      }
    } finally {
      if (!signal?.cancelled) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const signal = { cancelled: false };
    void loadCentres(signal);
    return () => { signal.cancelled = true; };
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

  useEffect(() => {
    if (!mapHostRef.current || mapRef.current) return;
    const map = L.map(mapHostRef.current, { zoomControl: false, scrollWheelZoom: false, zoomSnap: 1 })
      .setView([28.56, 77.21], 11);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;

    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    ro.observe(mapHostRef.current);

    return () => {
      ro.disconnect();
      mapRef.current = null;
      layerRef.current = null;
      fittedRef.current = "";
      try { map.remove(); } catch { /* ignore teardown race */ }
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const id = window.setTimeout(() => map.invalidateSize({ animate: false }), 120);
    return () => window.clearTimeout(id);
  }, [mobileView]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    for (const c of mappedCentres) {
      const isSelected = c.id === selectedId;
      const size = isSelected ? 28 : 22;
      const marker = L.marker([c.lat, c.lng], {
        title: c.name,
        icon: L.divIcon({
          className: `lp-pin${isSelected ? " is-selected" : ""}`,
          html: "<span></span>",
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        }),
      });
      const tooltipEl = document.createElement("span");
      tooltipEl.textContent = c.name;
      marker.bindTooltip(tooltipEl, { direction: "top", offset: [0, -14] });
      marker.on("click", () => {
        setSelectedId(c.id);
        itemRefs.current.get(c.id)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
      marker.addTo(layer);
    }

    const fitKey = mappedCentres.map((c) => c.id).join(",");
    if (!fitKey) {
      fittedRef.current = "";
    } else if (fitKey !== fittedRef.current) {
      fittedRef.current = fitKey;
      if (mappedCentres.length === 1) {
        map.setView([mappedCentres[0].lat, mappedCentres[0].lng], 14, { animate: false });
      } else {
        map.fitBounds(
          mappedCentres.map((c) => [c.lat, c.lng] as L.LatLngTuple),
          { padding: [44, 44], maxZoom: 13 },
        );
      }
    }
  }, [mappedCentres, selectedId]);

  const handleSelectCentre = (c: PublicCollectionCentre) => {
    setSelectedId(c.id);
    if (validCoords(c) && mapRef.current) {
      mapRef.current.flyTo([c.lat, c.lng], 14, { duration: 0.45 });
      if (window.matchMedia("(max-width: 900px)").matches) setMobileView("map");
    }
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

          <div className="tabs" role="tablist" aria-label={t("Centre filter", "केंद्र फ़िल्टर")}>
            <button
              type="button" role="tab" aria-selected={filter === "all"}
              className={`tab${filter === "all" ? " active" : ""}`}
              onClick={() => setFilter("all")}
            >
              {t(...LANDING_COPY.locator.filterAll)}
            </button>
            <button
              type="button" role="tab" aria-selected={filter === "mapped"}
              className={`tab${filter === "mapped" ? " active" : ""}`}
              onClick={() => setFilter("mapped")}
            >
              {t(...LANDING_COPY.locator.filterMapped)}
            </button>
          </div>

          <div className="tabs lp-mobile-toggle" role="group" aria-label={t("View mode", "दृश्य")}>
            <button
              type="button" className={`tab${mobileView === "list" ? " active" : ""}`}
              aria-pressed={mobileView === "list"} onClick={() => setMobileView("list")}
            >
              <List /> <span>{t(...LANDING_COPY.locator.viewList)}</span>
            </button>
            <button
              type="button" className={`tab${mobileView === "map" ? " active" : ""}`}
              aria-pressed={mobileView === "map"} onClick={() => setMobileView("map")}
            >
              <MapIcon /> <span>{t(...LANDING_COPY.locator.viewMap)}</span>
            </button>
          </div>
        </div>

        <div className={`lp-locator-grid view-${mobileView}`}>
          <div className="lp-map-shell">
            <div
              ref={mapHostRef} className="lp-map" role="region"
              aria-label={t("Active collection centres map", "सक्रिय संग्रह केंद्र मानचित्र")}
            />
            {!loading && !error && mappedCentres.length === 0 && (
              <div className="lp-map-empty">
                <MapPin aria-hidden="true" />
                <span>{t(...LANDING_COPY.locator.empty)}</span>
              </div>
            )}
          </div>

          <div className="lp-centre-panel">
            <div className="lp-centre-head">
              <strong>{t(...LANDING_COPY.locator.filterAll)}</strong>
              {!loading && !error && <span className="count-pill">{filtered.length}</span>}
            </div>

            {loading ? (
              <div className="lp-centre-skeletons" role="status" aria-live="polite">
                <span className="lp-sr-status">{t(...LANDING_COPY.locator.loading)}</span>
                <div className="skeleton lp-skel-card" />
                <div className="skeleton lp-skel-card" />
                <div className="skeleton lp-skel-card" />
              </div>
            ) : error ? (
              <div className="lp-state-box is-error" role="alert">
                <AlertCircle aria-hidden="true" />
                <p>{t(...LANDING_COPY.locator.error)}</p>
                <button type="button" className="sm" onClick={() => void loadCentres()}>
                  <RefreshCw /> <span>{t(...LANDING_COPY.locator.retry)}</span>
                </button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="lp-state-box">
                <MapPin aria-hidden="true" />
                <p>{t(...LANDING_COPY.locator.empty)}</p>
                {(query || filter !== "all") && (
                  <button type="button" className="sm" onClick={() => { setQuery(""); setFilter("all"); }}>
                    {t("Clear filters", "फ़िल्टर हटाएँ")}
                  </button>
                )}
              </div>
            ) : (
              <ul className="lp-centre-list">
                {filtered.map((c) => {
                  const hasMap = validCoords(c);
                  const isSelected = c.id === selectedId;
                  return (
                    <li
                      key={c.id}
                      ref={(el) => {
                        if (el) itemRefs.current.set(c.id, el);
                        else itemRefs.current.delete(c.id);
                      }}
                      className={`lp-centre-card${isSelected ? " is-selected" : ""}`}
                    >
                      <button
                        type="button" className="lp-centre-select"
                        aria-pressed={isSelected} onClick={() => handleSelectCentre(c)}
                      >
                        <div className="lp-centre-title-row">
                          <strong>{c.name}</strong>
                          <span className="chip active">{t(...LANDING_COPY.locator.activeBadge)}</span>
                        </div>
                        <span className="lp-centre-ward">{t(...LANDING_COPY.locator.locality)}: {c.ward}</span>
                        {c.address && <span className="lp-centre-addr">{c.address}</span>}
                        {c.contact && (
                          <span className="lp-centre-contact">
                            <Phone aria-hidden="true" />
                            <span>{t(...LANDING_COPY.locator.publicContact)}: {c.contact}</span>
                          </span>
                        )}
                      </button>

                      {hasMap ? (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`}
                          target="_blank" rel="noopener noreferrer" className="lp-directions-link"
                        >
                          <MapPin aria-hidden="true" />
                          <span>{t(...LANDING_COPY.locator.directions)}</span>
                          <ExternalLink aria-hidden="true" />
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

        <p className="lp-privacy-note">
          <Shield aria-hidden="true" />
          <span>{t(...LANDING_COPY.locator.privacyNote)}</span>
        </p>
      </div>
    </section>
  );
}
