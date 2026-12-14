# Natural-rhythm easter eggs
## Architecture
- js/ephemeris.js: unchanged compact sunrise/subsolar/moon-phase models and precise solar-longitude, term and pentad calculations. The almanac and horoscope continue to use their original models; this extraction does not swap their ephemeris.
- js/celestial-events.js: the existing IMO meteor predictions and new astronomical-event calculations. Uses vendored Astronomy Engine 2.1.19 (MIT), cached per UTC year, local Gregorian month, or location/event as appropriate.
- js/special-days.js: pure special-day policy, using injected calendar, location, preferences and celestial data.
- js/special-effects.js: one canvas loop, static glow layer, reduced motion, pause/resume, preferences, and one-shot fireworks.
- app.js: DOM orchestration and existing local-storage/sky-location boundary. No new location request.
## Eight new effects
| Trigger | Decoration |
|---|---|
| Solar eclipse while local solar contacts are active and Sun center is above horizon | Gradually dim background with a peak-based envelope |
| Total lunar eclipse while Moon center is above horizon and totality is active | Copper glow |
| Full moon in the closest 10% of the nearest perigee/apogee distance range | Larger warm moon glow |
| Second astronomical full moon in a local Gregorian month | Blue glow (artistic, not a physical change of color) |
| Jingzhe | Slow, faint horizon shimmer |
| Bailu | Stationary, breathing edge droplets |
| Shuangjiang | Subtle frosted corners |
| January 1, local 00:00:00–00:00:09 | Three small gold/coral fireworks, no late catch-up |
No live API, no additional permission prompt; scripts are cached in the PWA shell. Eclipses are suppressed without already granted coordinates, not estimated using a timezone city. Visibility means geometric/astronomical visibility, not a weather or observing forecast. The darkening envelope is artistic, not an irradiance model. Supermoon has no official numerical threshold; our convention is documented above, rather than claiming to match every published list. Full-moon effects use a local night midpoint within 24 hours of exact phase (and actual time within 36 hours); if a previously granted position is available, the Moon must be above the horizon. Meteor policy remains unchanged. See docs/meteor-showers.md.
## July 11
A fixed Gregorian day, every year, handled as a festival (`FESTIVALS.jul11` in js/special-days.js): warm dressing, no date note (the date line already shows the date), and the `celebration` animation in js/special-effects.js — five-petal blossoms drifting down, balloons on strings rising and swaying, and paper streamers curling as they fall, in the confetti palette. Like every festival it yields to a personal day and suppresses that day's eclipse, moon and meteor effects. Effects off and reduced motion suppress it.
## Priority and lifecycle
Personal day overrides all natural effects, even dressing-only. Festival and solar-term animations retain precedence, then New Year fireworks, solar/lunar eclipse, blue/supermoon, and meteor effects. Existing holiday/term date note and palette take priority. Static overlays run no animation loop. Effects off and reduced-motion suppress all decorative overlays and particles. Background tabs stop the animation loop; foreground refreshes date and visibility. Fireworks are recorded locally per year when actually launched; no repeat within the page or on a normal reload (persistent storage unavailable means page-local only, and independent tabs can race). The effect is limited to the first ten seconds of the local year and ends by 5.5 seconds after launch or the end of that window.
## References
- https://github.com/cosinekitty/astronomy/tree/v2.1.19/source/js
- https://eclipse.gsfc.nasa.gov/OH/OH2026.html
- https://eclipse.gsfc.nasa.gov/LEdecade/LEdecade2021.html
- https://science.nasa.gov/moon/supermoons/
- https://science.nasa.gov/solar-system/moon/super-blue-moons-your-questions-answered/
## Verification
Run node --test tests/natural-events.test.cjs tests/special-effects.test.cjs tests/meteor-showers.test.cjs and the full repository workflow. Date-dependent tests exercise the production modules with fixed instants and real positions, independent of the system clock.

Run `python tests/natural-effects.browser.py` with Playwright 1.57/Chromium for actual-page smoke tests at 390×844 and 1280×800. Set `NAM_EFFECT_SCREENSHOTS` to save screenshots. CI uploads these for visual inspection; the smoke test checks the rendered overlay, Canvas pixels/particle counts, clock, preference and one-shot behavior, not subjective aesthetic quality.
