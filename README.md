# Vatsal Garg Portfolio

A one-page portfolio that walks through a scroll-driven 3D corridor. The layout, motion and pacing follow the reference https://krupowies.com/. Everything in it is original: the content, the 3D scene and the code. The owner's avatar, mascot, models, sound and text were not reused.

Existing site link: https://vatsalgargg.github.io/Portfolio_Self

Run locally: `node server.mjs` (or `node server.mjs --port 5174`), then open http://127.0.0.1:5173. The preview server binds to loopback and serves only the explicit public files.

Sections: Home, About, Expertise, Experience (Now and Practice), Selected work and Contact. Selected work holds eight projects: InternShield, AuraSniff, Soil Sage, Knowledge Excellence CPAs, First Time Resolver Group, Dr. Vishal Physiotherapy, Gella & Co. and CTF & Pentesting. Bando and Razorpay Aegis are excluded. The page also keeps the education, certificates, contact details, PDF résumé download and the animated VG signature.

Motion:
- A preloader counts the real loading steps.
- The wheel is smoothed by `script.js` (touch, keys and scrollbars stay native).
- Each section pins its card while the camera flies down a corridor of bracket arches. The giant "VAT [ ] SAL" letters and the section words on the floor are built from Sora ExtraBold.
- The light shifts from day to dusk to night.
- Expertise chips float in the corridor, panels stand in Experience, and a project screen follows you through Selected work.
- Reduced-motion users get instant camera moves and no smoothing.
- The text is plain HTML, so the page still works without WebGL or JavaScript.

Run `node check.mjs` (set `PORT` if the server is not on 5173) with the preview server running.

The one runtime library is Three.js 0.172.0, vendored and pinned in `vendor/` with its MIT licence. There are no forms and no tracking. Fonts are self-hosted: Sora and DM Mono under the SIL Open Font License (see `assets/fonts`). `assets/fonts/sora-extrabold.typeface.json` holds only the glyphs the scene needs, generated from Sora ExtraBold with opentype.js. Project arrows lead to each live site, PyPI page, public repository or TryHackMe profile. The project screen and panel artwork are illustrative, not captured product UI.
