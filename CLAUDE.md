# Block Pop

Block Pop is an ad-free block-placing puzzle game. Martin is building it for his daughter to play on her iPhone. Spin mode is for his wife.

## Key facts
- **What it is:** a web app (HTML/CSS/JavaScript) that she adds to her iPhone home screen through Safari (Share → Add to Home Screen). It is not a native iOS app and won't go on the App Store.
- **Hosting:** this public repo, served by GitHub Pages. Every push to `main` deploys.
- **Scope:** Classic mode (endless play for a high score) and Spin mode (the same, but pieces can be turned). Adventure mode comes later.
- **Audience:** Classic is for a child (Martin's daughter) playing on an iPhone in Safari, installed to the home screen. Spin is for an adult (Martin's wife), so tune Spin's difficulty for an adult, not a child. Design for touch, portrait, and small screens first.

## Docs (the repo is the source of truth)
- `docs/gameplay-mechanics.md`: how the game plays (board, pieces, clearing, scoring, game over).
- `docs/decisions.md`: decisions made so far and the reasons for them.

When a new decision is made, record it in `docs/decisions.md`.

## Requirements
- Works offline once installed (service worker + web app manifest).
- Includes an "update available" check so the installed copy picks up new deploys.
- No ads, no tracking, no third-party scripts.
- Keep it simple: static files only, no backend.

## Naming
- Never use another existing game's name in branch names, commit messages, code, docs or file names. This repo is public. Name branches after the work, e.g. `claude/bold-look-screen-shake`.
