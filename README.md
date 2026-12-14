# yiagrisha

Static portfolio. The site opens at `index.html`; `layout-sample.html` redirects old preview links. To publish on GitHub Pages, select the `main` branch and `/ (root)` in Settings → Pages. No build is required. Before committing, run `node tools/stamp-versions.mjs`: it updates the `?v=` cache-busting tags so visitors get changed files instead of cached ones.

The main page uses relative asset URLs so it can run both under `/yiagrisha/` on GitHub Pages and at the root of a custom domain. Keep the `CNAME` file if GitHub adds it when a domain is connected.

The cassette player streams the tracks listed in `images/portfolio/mixtape/mixtape.json`. Audio and model credits are in [the mixtape notes](images/portfolio/mixtape/README.md) and [interaction-audio credits](images/portfolio/interaction-sfx/CREDITS.md).

The existing source license is in [LICENSE](LICENSE). Vendored Three.js and PT Root UI have their own licenses.
