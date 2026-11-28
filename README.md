# Block Pop

An ad-free block-placing puzzle game, built as a web app to play from an iPhone home screen.

- How it plays: [docs/gameplay-mechanics.md](docs/gameplay-mechanics.md)
- Decisions so far: [docs/decisions.md](docs/decisions.md)

## Play
Open the GitHub Pages site in Safari on the iPhone, then Share → Add to Home Screen.

## Develop
Static files only, no build step. To try it locally: `python3 -m http.server` and open http://localhost:8000.

- `js/logic.js`: game rules (no DOM, unit-tested)
- `js/main.js`: drawing, touch input, animation, saving, update check
- `sw.js`: offline cache. **Bump `VERSION` in every release** so installed copies update.

Tests (Node 20+): `npm test` for the rules, `npm run test:e2e` for the browser test (needs Playwright).
