# Weather Migration Guide (`s.low` to Shelter-Specific Open-Meteo Forecasts)

## Provider & Free-Tier Compliance
- Sole weather provider: **Open-Meteo** (`https://api.open-meteo.com/v1/forecast`).
- No other provider, IMD API, or fallback provider is used.
- Free non-commercial API limits (verified 2026-12): 600 calls/min, 5,000 calls/hour, 10,000 calls/day.
- Attribution required everywhere weather is rendered: `Weather data by Open-Meteo.com` linked to `https://open-meteo.com/`.
- Default refresh cadence: **3 hours** (`refreshIntervalMinutes: 180`), checked by the existing hourly EventBridge rule (`rate(60 minutes)`). Grid rounding (`dedupGridDegrees: 0.02`, ~2.2 km) deduplicates nearby shelters.
- For 4 South Delhi shelters: ~8-32 API calls/day (<0.32% of daily free tier).

## Data Model Changes (Single-Table DynamoDB, Zero Scans/GSIs)
| `pk` | `sk` | Purpose |
| --- | --- | --- |
| `<org>#<city>` | `weather#<siteId>` | Per-shelter `ShelterWeatherRecord` (requested vs grid coords, timezone, elevation, current/hourly/daily, freshness, errors). Stored separately from `meta` so weather refreshes never bump board `version` or conflict with volunteer claims. |
| `<org>#<city>` | `wcfg` | Org-specific `WeatherConfig` (admin-only edits). |
| `wcache` | `<gridKey>` | Shared public Open-Meteo grid forecast cache with DynamoDB `ttl` (contains zero PII or tenant identifiers). |

## Backward Compatibility & Migration
1. Existing DynamoDB `meta.low` values remain untouched (non-destructive).
2. `resolveShelterMinTemp()` in `packages/weather-policy.ts` prefers destination shelter `weather#<siteId>` overnight temperatures (`shelter_overnight`), then shelter daily minimums (`shelter_daily`), and falls back to legacy `s.low` (`legacy_global`) **only** when no shelter-specific record exists.
3. Shelters lacking valid coordinates are never fabricated; their record is saved as `freshness: "unavailable"`, `providerStatus: "missing_coords"`.
4. `cold-risk` returns `"Unknown"` when weather is missing, invalid, or expired beyond 24 hours — never `"Normal"`.
5. Picked-up surplus reroutes always bypass the cold-weather warmth gate (`>= 4`).

## Rollback Strategy
- Revert Lambda code to the previous release if needed; existing `meta`, `sites`, `lots`, `needs`, `claims`, and `meta.low` items remain intact and readable.
- `weather#*`, `wcfg`, and `wcache` items are isolated and can safely remain or expire via TTL.
