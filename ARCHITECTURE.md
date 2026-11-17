# Architecture

Dependency-free HTML, CSS and JavaScript. Fonts and portrait are local assets. Native pointer capture drives the ID card, which can be dragged anywhere inside the viewport (its strap stretches from the anchor and a spring returns it); requestAnimationFrame runs only while moving. IntersectionObserver drives reveals and signature. Native details elements provide keyboard-accessible accordions.

server.mjs is a loopback-only preview with an exact public-file allowlist, CSP, nosniff and method restrictions. No authentication, API, database, form submission, analytics, user storage, or secrets. External navigation is limited to supplied professional profiles and mail/tel links.
