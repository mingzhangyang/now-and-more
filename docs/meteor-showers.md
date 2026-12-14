# Meteor showers in the special-day effects
The homepage acknowledges nine recurring visual showers. The animation is a
decorative acknowledgement of the predicted peak, not a live observing
forecast, a weather forecast, or a simulation of physical meteor counts.

## Data and coordinate frame
- Jürgen Rendtel (ed.), International Meteor Organization (IMO), [2026 Meteor
  Shower Calendar](https://www.imo.net/files/meteor-shower/cal2026.pdf), Table 5
  (p. 25) and individual shower descriptions.
- [2027 Meteor Shower Calendar](https://www.imo.net/files/meteor-shower/cal2027.pdf),
  Table 5 and shower descriptions.
- [2026 Geminids observing update](https://www.imo.net/2026/12/viewing-the-2026-geminid-meteor-shower/).

The nominal longitude and typical ZHR/declination come from the working lists.
The existing solar-term solver finds the nominal peak of each UTC year using
the geometric longitude referred to J2000 (approximate general precession
correction, no aberration or nutation). The apparent-of-date solar-term path
is unchanged. Computed peaks are estimates: the underlying stream varies,
and sub-degree uncertainty can mean hours.

The METEOR_FORECASTS table takes precedence for timed regular maxima in
2026/2027; Perseids uses the midpoint of the published time range, and the
2027 ZHR uses the lower end of the quoted 110+ rate. Speculative dust-trail
encounters are not treated as certain events. Add new year entries from IMO
publications as available; date-only and unlisted years work offline.

## Presentation
- A local night belongs to its midnight. If that midnight lies less than 24
  hours from a peak, the effect is eligible throughout the night. This is
  an artistic window, not the shower's physical activity duration.
- Previously granted coordinates or an existing timezone city enable a
  civil-twilight check (Sun at or below -6 degrees) and exclude radiants
  that never rise at that latitude. No new location permission or network
  request is made. Otherwise use 19:00–05:00 local clock time.
- Reevaluate by the minute; use calendar arithmetic across midnight and DST.
  Cache the nine peaks per UTC year.
- Personal-day, festival and solar-term effects retain precedence. Existing
  reduced-motion, effects-toggle and background-tab rules are preserved.
  Strong showers retain the old cadence; weaker ones are sparser.
- A bilingual near-peak note appears only for a natural meteor animation
  when no existing special-day note takes precedence.

## Regression
Run node --test tests/meteor-showers.test.cjs and the full existing test suite.
The tests compare the independent J2000 calculation against timed 2026/27
IMO forecasts and cover midnight continuity, twilight, polar locations,
future years, cadence and special-day precedence.

The meteor implementation now lives in js/celestial-events.js; the unchanged shared solar solver lives in js/ephemeris.js. See docs/natural-rhythm-easter-eggs.md for the new scheduler and priority rules.
