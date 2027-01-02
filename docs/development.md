# Develop and test the frontend

Run commands from this repository root unless a step gives another directory.

## Getting started

Use the Node.js version pinned in `.nvmrc` and npm. This matches CI and the
container builds. Older Node versions can fail the test dependencies' engine checks.

```bash
npm ci
npm run dev                  # http://localhost:5173
```

The first development start or build downloads Bespoke Serif from Fontshare. The files are cached
locally and served by the app; subsequent starts can use the cached copies. Run
`npm run fonts:download` to fetch missing copies. The font files are excluded from Git under the
[ITF Free Font License](https://www.fontshare.com/licenses/fs-1-1). The license permits using and
self-hosting the fonts for the app. Each developer must obtain their own copy from Fontshare.

In dev, the app calls same-origin `/api/...` and Vite proxies it to the backend at
`VITE_API_PROXY_TARGET` (default `http://localhost:8080`). Start the backend from
`disease-prediction-be` with `./mvnw spring-boot:run`. To override a default, put the variable in a
local `.env` file (git-ignored).

## Scripts

| Script                            | What it does                                              |
| --------------------------------- | --------------------------------------------------------- |
| `npm run dev`                     | Vite dev server with the `/api` proxy                     |
| `npm run build`                   | Type-check and build the production bundle into `dist/`   |
| `npm run preview`                 | Serve the built bundle locally                            |
| `npm run lint`                    | ESLint (no warnings allowed)                              |
| `npm run format` / `format:check` | Prettier                                                  |
| `npm test`                        | Unit tests (Vitest + React Testing Library)               |
| `npm run test:integration`        | Integration tests (page + hook + HTTP client against MSW) |
| `npm run coverage`                | All tests with coverage → `coverage/lcov.info`            |
| `npm run audit`                   | `npm audit --audit-level=high`                            |

Lint checks the rules of Hooks and Hook dependencies. The additional React Compiler rules in
the Hooks plugin are not enabled yet.

## Configuration

| Variable                | Used by                     | Default                 | Meaning                                     |
| ----------------------- | --------------------------- | ----------------------- | ------------------------------------------- |
| `VITE_API_BASE_URL`     | browser bundle (build time) | empty                   | Backend origin. Empty = same-origin `/api`. |
| `VITE_API_PROXY_TARGET` | Vite dev server             | `http://localhost:8080` | Where `/api` is proxied in dev.             |
| `VITE_HANKO_API_URL`    | browser bundle (build time) | `http://localhost:8100` | Hanko public API used for sign-in.          |

## User interface

The app uses Radix Themes for shared interface components and Lucide for icons. The theme follows
the system color preference until the user selects light or dark with the header control. That
choice is stored in browser local storage. The theme is configured in `src/AppProviders.tsx`; the
theme's token and component stylesheets are loaded before `src/styles.css`. Add the Radix layout or
utility stylesheets only when using those features. The app's CSS variables define the Pocket Doc
palette for existing components and Hanko Elements. See [the design guide](../DESIGN.md) before
adding or changing UI.

Each route has a descriptive browser title in `src/routing/pageTitle.ts`. Add a title there when
adding a route; keep patient details and invitation tokens out of titles. The browser tab icon in
`public/favicon.svg` uses the same pocket mark as the app header.

The symptom checklist starts with collapsed categories. Search matches symptom and category names
and some common alternative terms, and opens matching groups. Selected symptoms remain visible and
can be removed when a group is collapsed or a search hides it. The search and category state remain
when switching input methods, but only the active method is submitted. The decorative body-area icons come from
[Health Icons](https://healthicons.org/), whose icons use the CC0 public domain dedication. The
canonical symptom identifiers sent to the backend are unchanged.

The landing page uses public-domain vector illustrations:
[Stethoscope by oksmith](https://openclipart.org/detail/314248/stethoscope) (adapted and recolored),
[Ginkgo Leaf by j4p4n](https://openclipart.org/detail/290887/gingko-leaf-green), and
[Fern Leaf Silhouette by GDJ](https://openclipart.org/detail/314892) (recolored). Bespoke Serif is
used for headings and the wordmark; body text uses the system sans-serif stack.

Radix Themes ships a shared stylesheet. Check the production build's compressed CSS and JavaScript
sizes with `npm run build` when adding components or dependencies. Prefer CSS for simple transitions
and respect the reduced-motion setting.
