# Architecture

Static HTML, CSS and JavaScript with one vendored, pinned library (Three.js 0.172.0 in `vendor/`, imports rewritten to local paths because inline import maps would break the CSP).

- `boot.js` marks the page as scripted before first paint so pinned layouts and the preloader apply only when JavaScript runs.
- `script.js` (module) owns the page: preloader, wheel smoothing, section pinning state (`.is-in`, nav `aria-current`, tone), work-case switching, expertise filters, count-ups, IST clock, copy-email, menu and cursor. It imports `world.js` dynamically; if WebGL2 or the import fails, the page keeps working on a CSS gradient.
- `world.js` builds the scene: sky shader, a reflective floor (a plain floor on small or low-power devices), instanced bracket arches with emissive strips, extruded type, canvas-textured panels and project screen, a guide light, and projected HTML chips. The camera follows a per-section track computed from scroll position and is smoothed with frame-rate-independent damping. Rendering stops when the tab is hidden. `?debug` exposes a benchmark hook for local testing only.

server.mjs is a loopback-only preview with an exact public-file allowlist, CSP (`script-src 'self'`), nosniff and method restrictions. There is no authentication, API, database, form submission, analytics, user storage or secrets. External navigation is limited to the project sites, professional profiles and mail/tel links.
