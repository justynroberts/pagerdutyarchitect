# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

PagerDuty Architect (internal name **dwell**: package name, binary name, `*.dwell.json` files) maps a process as a flowchart, gives every step a Current and a Future time, and turns the difference into a value case. The README is the user-facing spec. Keep it accurate when behaviour changes, because it is detailed and people rely on it.

## Commands

```bash
npm run dev          # Vite on http://localhost:5817 (strictPort: a clash fails, it won't pick another port)
npm test             # vitest run (jsdom, globals, setup in src/test/setup.ts)
npx vitest run src/lib/arrange.test.ts      # one file
npx vitest run -t "name of test"            # one test by name
npm run typecheck    # app tsconfig + mcp/tsconfig.json
npm run build        # typecheck both, then vite build into dist/
npm run mcp          # Node MCP server on stdio (tsx mcp/server.ts); npm run dev also serves it at /mcp

cd go && go test ./...           # Go port tests
scripts/build-go.sh [all]        # web build + regenerate go/data + embed dist into go/web + go build into release/
scripts/build-mac.sh             # signed, notarised .dmg and appcast.xml (never tags or publishes)
```

Run `npm run build` after TypeScript changes. It also catches breakage in the MCP server, which compiles against `src/lib`.

## Architecture

**One document model, three consumers.** `src/lib/doc.ts` holds the diagram as plain data (`DwellDoc`) and every edit to it as pure functions: no React, no store, no browser. The React app (`src/store.ts`, a Zustand store), the tests and the MCP server (`mcp/tools.ts`) all go through these functions, so a diagram built by an AI behaves exactly like one drawn by hand. Put new diagram behaviour in `src/lib/` and call it from both the store and the MCP tool. Anything `doc.ts` imports must stay Node-safe, because `mcp/tsconfig.json` compiles it for Node.

**Current and Future are one graph.** There is a single node/edge list, not two diagrams. `presence` (`both` / `current-only` / `future-only`) on nodes and edges decides which state shows them. Nodes carry `current` and `future` minutes and an optional `futurePos` for a separate Future layout. Edges carry per-state routing `lanes`. A step removed in Future stays as a ghost. Fields commented "derived at render time, never stored" in `src/types.ts` (`dim`, `ghost`, `lit`, `lane`, `dir`) must not be persisted.

**Default step times** live in `SEED_CATALOGUE` in `src/lib/seed.ts`, with a note per step in `TIMING_BASIS`. They are hands-on effort in minutes, and `s(n)` writes seconds. After changing any of them:
- Regenerate `go/data`.
- Update the hard-coded sample totals in `src/lib/analysis.test.ts` and `go/dwell_test.go`.
- If a saved browser catalogue must pick the new values up, add a store migration like v5's (`src/lib/seedTimesV4.ts` keeps the previous defaults).

**Time and value maths.** Time is in `src/lib/time.ts`: effort per run = minutes × share of runs, summed (not elapsed time); savings split by `lever` (`ai` / `automation`); `overrides` let typed figures replace calculated ones. The value assessment (stage 4) is in `commercial.ts`, `valueStory.ts` and `valueSlide.ts`. Layout is `layout.ts` (dagre, node dims, handles), `arrange.ts` (the Arrange/Tidy algorithm, per state) and `route.ts` (closest-side connector routing).

**Live file sync.** Diagrams are files in `diagrams/` (override with `DWELL_DIR`). Two shared files sit beside them:
- `diagrams/catalogue.json`: custom catalogue items.
- `diagrams/timings.json`: the user's times for built-in steps, from File > Step timings.

Timings have their own file on purpose. Clients older than 0.3.16 rewrite `catalogue.json` with custom items only and would erase anything else in it. Both MCP servers apply `timings.json` in `fullCatalogue()` (Node) and `allCatalogue()` (Go). The MCP server writes them through `mcp/store.ts`. `vite-diagrams.ts`, a Vite plugin active only in dev and preview, serves `/api/diagrams`, watches the folder and pushes changes over SSE. `src/lib/sync.ts` keeps the open diagram and the file in step in both directions, and stays off quietly when the API isn't there.

**Slide rendering without a browser.** `src/lib/slideSvg.ts` draws the slide as an SVG string. The app uses it for SVG export. `mcp/render.ts` wraps it for Node, reading `src/assets/waves.png` from disk, and the MCP server rasterises it with `@resvg/resvg-js`. The in-app PNG export (`src/lib/export.ts`) uses `html-to-image` on the live canvas instead, so the two PNGs are close but not identical.

**The Go port (`go/`) is a second implementation.** It is a single binary, standard library only, that embeds the built web app (`go/web`, copied from `dist/`), serves the diagrams folder with live sync and includes its own MCP server (`go mcp`). It is not generated from the TypeScript, apart from `go/data/`, which `scripts/export-go-data.ts` writes from the TS source (seed catalogue, sample diagram, icon/brand names, palette, logo, waves). After changing the seed catalogue, sample, icons, brands, palette or logo, regenerate `go/data` (`scripts/build-go.sh` does it). After changing MCP tools, `check.ts`, mermaid export or doc parsing, make the same change in the matching `go/*.go` file. The Go MCP has no PNG export, and its layout is a simpler layered one.

**MCP tools** are registered in `createServer()` in `mcp/tools.ts` (zod schemas) and listed in the README's tools table. Keep that table in step. There are two transports:
- **stdio:** `mcp/server.ts` (Node), and `dwell mcp` (Go).
- **HTTP at `/mcp`:** stateless Streamable HTTP with JSON replies, served while the app runs. Node serves it from `vite-diagrams.ts` with a fresh server per request. Go serves it from `go/mcphttp.go` through the same `handleRPC` as stdio.

Both HTTP versions refuse foreign `Origin`s. The Node one also refuses non-loopback clients, because `vite --host` listens on the network. `.mcp.json` registers the stdio server as `pagerduty-architect`.

## Releasing a version

A release commit is titled `Version x.y.z` and touches `package.json`, `package-lock.json`, the version in `go/main.go` and a new `mac/whats-new/<x.y.z>.html`. Then `scripts/build-mac.sh` and `gh release create v<version> release/PagerDuty-Architect-<version>.dmg release/appcast.xml`. Sparkle updates need both files on the release. The EdDSA signing key is in the login keychain under account `pagerduty-architect`.

## Conventions

- Port 5817 everywhere: Vite dev/preview, the Go binary, Docker.
- Three themes (Green is the default, then Dark and Light, plus Auto), checked with axe. Type is Helvetica Neue with system fallbacks, no web fonts.
- Commit subjects describe the user-visible behaviour in plain English (see `git log`), not the code change.
