# Block Pop — Decisions

## Name: Block Pop
- **Date:** 2026-11-28
- **Decision:** The game is called **Block Pop**. The repo name is `block-pop`.
- **Why:**
  - It's short, easy for a child to say, and fits under a home-screen icon without being cut off.
  - It's an original name rather than one borrowed from an existing game, which matters because the repo is public.

## Scope: Classic mode first
- **Date:** 2026-11-28
- **Decision:** Build **Classic mode** first: endless play for a high score.
- **Deferred:** Adventure mode (set puzzles with goals, such as clearing gems or revealing a picture) will come later, once Classic is done.

## Platform: web app, not native iOS
- **Date:** 2026-11-28
- **Decision:** Build Block Pop as a web app (HTML/JavaScript) that is added to the iPhone home screen through Safari (Share → Add to Home Screen). It is not a native Swift app.
- **Why:**
  - A native iOS app needs a Mac with Xcode to build and install.
  - Apps installed with a free Apple ID stop working after 7 days.
  - A web app can be built and tested entirely through Claude Code, works offline once installed, and never expires.
- **Note:** The app needs a small "update available" check so the copy saved on the phone picks up new deploys.

## Hosting: public GitHub repo + GitHub Pages
- **Date:** 2026-11-28
- **Decision:** Host the code in a **public GitHub repo** and serve it with **GitHub Pages**. Every push to the main branch redeploys automatically.
- **Why:** It's the simplest setup: one account, nothing else to connect, and it's free. The usage limits (about 100 GB a month of bandwidth and about 10 builds an hour, both soft limits) are far beyond what this game needs.
- **Trade-off accepted:** The source code is publicly visible.

### Alternatives considered
- **Cloudflare Pages (with a private repo)**
  - Considered but not chosen this time, **purely to keep things simple**. It was otherwise a strong option.
  - It keeps the code private and has generous free limits: 500 builds a month and unlimited bandwidth.
  - Every branch or pull request gets its own preview link.
  - It needs a one-off link to GitHub.
  - It's a good fallback if private code or preview links become important.
- **Netlify:** Rejected. The free plan allows about 20 production deploys a month (300 credits, 15 per deploy), and sites pause when the credits run out.
