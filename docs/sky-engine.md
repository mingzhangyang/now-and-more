# Sky Engine in Now, and More (M4)

now-and-more does not keep its own copy of the sky algorithms. Star positions
and the watercolour illustration come from one pinned build of the Sky Engine
SDK. Elsewhere (`mingzhangyang/elsewhere`, `packages/sky-engine`) is the only
place those algorithms are edited. This repo owns the card, the evening-time
rule, the place guess, the clear-sky disclosure, and the signature asterisms.

## Pinned release

| | |
| --- | --- |
| Version | 0.3.0 |
| Tag | `sky-engine-v0.3.0` |
| Source commit | `526b1a93abaca9c64f09a47f7d34c852b8b6d910` (Elsewhere `main`) |
| Release | https://github.com/mingzhangyang/elsewhere/releases/tag/sky-engine-v0.3.0 |
| Files | `vendor/sky-engine/0.3.0/` |
| Rollback | `vendor/sky-engine/0.2.0/` (commit `c177b659cf1bc5200698c11d3ec408890fbcc297`), kept, not precached |

Those five files are the release artifacts, byte for byte. Do not reformat or
patch `sky-engine.mjs` or `stars.json`. Licences travel with them:
`sky-engine-NOTICES.txt` (MIT source, CC BY-SA 4.0 HYG catalog, dependency
notices). The page never fetches Elsewhere, GitHub, or an npm CDN at runtime.

Check a checkout:

```sh
cd vendor/sky-engine/0.3.0
sha256sum -c SHA256SUMS --ignore-missing
```

`SHA256SUMS` also lists the npm tarball, the optional landscape archive, the
optional Moon-texture archive, and `moon-lroc.jpg`. This site vendors the
browser module, the catalog, the notices, and `moon-lroc.jpg` (NASA public
domain, sha256 `f7130a1822681fa7512d7dcfd40db8c10b9ba4f06777910348698260ed7a2170`).
It does not vendor the npm tarball, the landscape archive, or the 0.3.0
`sky-engine.lite.mjs` (the page uses the full build, which bundles the Temporal
polyfill). Illustrations use the procedural `ridge` landscape. `stars.json` and
`moon-lroc.jpg` are the same bytes as 0.2.0 (`stars.json` also as 0.1.0).

### 0.3.0 notes

- The page calls only stable root exports: `createSkyScene`,
  `starCatalogLoaded`, `decodeStarColumns`, `renderIllustration`,
  `renderSkyChart`, `installMoonTexture`, `renderMoonPhase`. None of the
  0.3.0 removals (`STAR_CATALOG`, `CONSTELLATIONS`) or the functions moved to
  `advanced` are used; `tests/sky-fixtures.test.cjs` checks this.
- Engine failures are `SkyEngineError` with a `code`. A cancellation still has
  `name === "AbortError"` (`code: "CANCELLED"`). `js/app.js` decides whether a
  paint is stale from its own `AbortController` signal, not from the error, so
  nothing there changed.
- Fixed-scene positions are unchanged; `tests/fixtures/sky-scenes.json` was
  not re-pinned. Moon portraits render about 2.5 times faster and may differ
  by at most 1 in an RGB channel.

## Who does what

`js/sky-engine-adapter.js` loads the ESM and `stars.json` once, joins concurrent
catalog loads, caches a handful of scenes (keyed by place and minute), and
paints a canvas. A failed load is cleared so the card can retry. It does not
fall back to a second engine.

`js/app.js` still decides:

- Chart: the visitor's time zone, the matching city among the 42, or latitude
  35° and the zone's longitude. The card still says the position is estimated.
- Illustration: a session geolocation fix if one was already granted, otherwise
  one of the 42 cities at that city's own 21:00. No new permission is requested
  beyond the existing illustration prompt. The paper names a city or "where you
  are", never coordinates.
- Evening rule: 21:00 local, or the current time once 21:00 has passed.
- Weather: clear-sky assumption (`weather: "clear"`), not a forecast.
- Signature asterism: `SKY_PATTERNS` in `js/data.js`. Edges are real `hyg-N`
  ids. The choice (in season, mostly above the horizon, vector average so a
  pattern can cross azimuth 0°) stays here. If none qualifies, the illustration
  keeps a fixed view (south in the north, north in the south, altitude 30°,
  fov 66°) instead of Elsewhere's automatic framing.
- The circular chart is `renderSkyChart` (midnight theme, magnitude 6,
  north up, east left). It is not a second ephemeris. Signature lines stay
  in the caption; the engine draws the disc, the planets, and its own
  calculated-position footer.
- The moon card is `renderMoonPhase` of the same scene kind, for the current
  time rather than 21:00, oriented from the time-zone estimate. It uses the
  vendored NASA texture. Sunrise, solar terms, and tropical astrology are
  still not the SDK. `moonPhase()` remains in the file and is not the card.

Chart and illustration for one draw share one `createSkyScene` result, so the
Sun, Moon, planets and stars cannot disagree between those surfaces.

## Service worker

The shell cache name in `sw.js` precaches `sky-engine.mjs`, `stars.json`, and
`moon-lroc.jpg` for this exact directory, plus the adapter. Activating the
worker deletes every other cache name, so an older shell cannot pair a new
module with an old catalog or an old lunar map. The version lives in the
path (`0.3.0`), not in `latest`.

## Upgrade

1. Confirm the Elsewhere release workflow is green and the tag is on `main`.
2. `node scripts/update-sky-engine.mjs sky-engine-vX.Y.Z`
3. Point `BASE` in `js/sky-engine-adapter.js` and the precache URLs in `sw.js`
   at `vendor/sky-engine/X.Y.Z/`. Record the new source commit in the adapter
   and in this file.
4. Bump `nam-vN` and every `?v=N` in the same commit.
5. Re-pin `tests/fixtures/sky-scenes.json` only if the new engine is supposed
   to move those positions; otherwise the fixture test should stay green.
6. `node --check` the scripts listed in `.github/workflows/dedup.yml`, then
   `node --test tests/*.test.cjs`.
7. In a browser: day, twilight and night; both hemispheres; a pattern that
   crosses north; moon up and moon down; illustration and chart; offline reload
   after one online load; a failed fetch then retry.

## Rollback

Keep the previous `vendor/sky-engine/<old>/` directory (or restore it from the
old commit). Point the adapter and the service worker back at it and bump
`nam-vN` again so clients do not mix directories. Do not point runtime URLs at
`main`.

## What M5 can reuse

`tests/fixtures/sky-scenes.json` is seven fixed observers (night, twilight,
high latitude summer, both hemispheres, the equator) with sun, moon, five
bright stars and the five naked-eye planets, checked against this exact SDK
build in `tests/sky-sdk.test.cjs`.

Screenshots from the 0.1.0 browser pass (day, twilight, night, both
hemispheres, a pattern across north, moon up and down, chart, illustration,
keepsake, offline reload, failed fetch then retry) are in
`docs/sky-engine/evidence/`. The 0.2.0 bundle keeps the same catalog and the same fixed-scene positions.
The circular chart and the moon card are now `renderSkyChart` and
`renderMoonPhase`. A new browser pass for those two surfaces is in
`docs/sky-engine/evidence/` (`17-chart-v020.png`, `18-moon-v020.png`).
The 0.3.0 pass (day, twilight, night, both hemispheres, Cassiopeia across
north, moon up and down, chart and illustration, offline reload, failed fetch
then retry) is `20`–`30` plus `report-v030.json`.

### Shared release fixtures (M5)

Since 0.3.0 the npm archive `orangely-sky-engine-<version>.tgz` carries
Elsewhere's own reference results, `package/fixtures/sky-engine-fixtures.json`
(the `@orangely/sky-engine/fixtures.json` export), and their checker,
`package/fixtures/verify.mjs`, which uses only the public API.
`tests/sky-fixtures.test.cjs` downloads that archive from the pinned release,
checks it against the vendored `SHA256SUMS`, unpacks the two files, and runs
`verifySkyEngineFixtures` against `vendor/sky-engine/<version>/sky-engine.mjs`
(astronomy for every fixture observer, and lunar portrait pixels within the
published tolerance).

- The archive and the two files are not part of the site. They are cached
  outside the repository (the repository root is the deployed site):
  `$SKY_ENGINE_CACHE_DIR`, else `$XDG_CACHE_HOME/now-and-more/sky-engine/<version>/`,
  else `~/.cache/now-and-more/sky-engine/<version>/`. A cached archive is
  re-hashed on every run.
- Local runs only: with no cached archive, a rejected download can skip the
  test with a reason naming the release and cache directory. A corrupt cache
  is replaced only after a verified download; if it cannot be repaired, the
  test fails. HTTP errors, download checksum mismatches and fixture failures
  also fail the test.
- CI (`CI=true` or `CI=1`): the shared fixtures are mandatory. The `dedup` job's
  `node --test` downloads about 360 KB from the GitHub release once per run;
  an unavailable download without a verified cache fails the job. No npm
  package or workflow step was added.
- On an upgrade, bump `VERSION` in that test with the adapter.


### Module-load recovery regression

A failed dynamic import advances through at most three retry URLs within the
same pinned SDK directory. A successful module remains shared; catalog and
texture retries do not advance the module URL. After the last failed import,
the retry control explicitly offers a page reload. The service worker maps
retry URLs to the canonical versioned module cache key.

Run the focused Chromium regression with Python Playwright installed:
`python tests/sky-retry.browser.py` (set `CHROMIUM_PATH` to an installed Chromium
if needed). It runs in CI in the `picture-browser` job. Its fixture page
stubs the stage surface (`stageSurface`, `stageShowsEnvelope`,
`imageModalSel`); keep those stubs in step when the card handlers change. It serves the production adapter, card retry/event handlers, and
service worker with a small SDK fixture; it does not render astronomical scenes.
