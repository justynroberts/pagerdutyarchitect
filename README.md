# PagerDuty Architect

Map a process, attach time to every step, and see what automation gives back.

Pick steps from the catalogue on the left (each one carries a time taken now and a time taken after automation), connect them on the canvas, and flip between **Current** and **Future**. In Future, time that automation removes shows as hatched green on each step's time bar, and steps it replaces stay on the sheet as struck-through ghosts.

The stages under the top bar walk through it in order: **1 Assumptions** (the customer's volumes, rates and value inputs), **2 Current state**, **3 Future state** and **4 Value** (the value assessment). Each stage shows its headline figure; Back and Next move one stage at a time, and `1` to `4` jump straight to one.

The bundled sample is an alert engagement process: monitors, DXP triage, quick-fix and severity decisions, change approval, stakeholder comms, and a Paige SRE Agent query in the future state. All figures are samples. Edit anything.

## Run it

```bash
npm install
npm run dev        # http://localhost:5817
npm test           # unit tests
npm run build      # typecheck + production build into dist/
```

Docker:

```bash
docker compose up --build   # http://localhost:5817
```

## How it works

- **Catalogue** (left). Signals, steps, decisions, handoffs, waits, documents, systems, sub-processes, automated steps and outputs, filtered by section: Incident, PagerDuty (Event Orchestration, AIOps, on-call paging, Incident Workflows, SRE Agent, Runbook Automation, Advance, Status Pages, Scribe, postmortems, Insights), Monitoring (Datadog, Splunk, Dynatrace, New Relic, Grafana, Prometheus, Elastic, Sentry and more), CI/CD (GitHub Actions, GitLab CI, Jenkins, CircleCI, Argo CD, Terraform, Kubernetes, Helm and pipeline stages) and Other. Items can carry a brand mark; *New catalogue item* lets you add any tool, pick its section and mark. Click an item to chain it from the selected step, or drag it onto the canvas. Dropping or releasing a step near another one joins them automatically (signals always start a flow, outputs end one, and two signals or two outputs are never joined) and lines it up with its neighbour. Add your own with *New catalogue item*; edits apply to the catalogue, not to steps already on the canvas.
- **Step kinds**. Each kind has its own flowchart shape: arrow signal, plain step, diamond decision, notched handoff (escalation or handover), D-shaped wait, wavy document, cylinder system, double-sided sub-process, clipped automated step and rounded output.
- **Icon or logo**. In the inspector, *Icon or logo* opens icons and vendor logos. Tick *PagerDuty capability* to show a step as a PagerDuty component: its own function icon on the PagerDuty-green tile with the PagerDuty mark.
- **Canvas**. Drag from a step's edge handle to another step to connect. Decisions label their first two outgoing connections Yes and No. Hover a step to see its handles.
- **Inspector** (right). Label, tool, icon, minutes now and after, share of runs, which state it appears in, notes. With nothing selected it ranks where the time comes back. Hidden in Current and open in Future; close or open it in Future and that choice sticks. Clicking a step brings it back in either.
- **Appears in**. *Both*, *Current only* (ghosted in Future) or *Future only* (hidden in Current). The same setting exists on connections so a route can be replaced rather than just removed.
- **Share of runs**. A step that only 40% of incidents reach counts for 40% of its time in the totals. Totals are expected effort per run, not elapsed time, so parallel steps are summed.
- **Benefit comes from**. Mark a step as AI or Automation and Future shows an AI or Auto tag on it, with the overview splitting the saved time between the two. On each step, Current shows what it takes today; Future shows that same figure with what comes off it.
- **Arrange**. Lays out the state showing on its own: Current leaves no gaps for steps it hides, Future includes the ghosts of what was removed. A connector that skips columns follows a lane kept clear for it, past the steps in between, until you move either end. Areas drawn around steps are redrawn around them.
- **Connectors**. Lines take the closest sides for where the steps sit (side by side runs across, stacked runs up or down, a step behind is reached the short way) and redraw as you move steps; nearly level ones run straight. Dragging a line from one side handle onto another keeps those sides, so a step can take lines on several sides; dropping on a step's middle takes the closest. In the inspector, Leaves from and Arrives at show Auto (and the side it chose) or the pinned side; pick Auto to unpin. Arrange unpins everything. Drag either end onto another step to reconnect, switch between elbow, curve and straight, or reverse it.
- **Flows**. A flow is a named path of connectors. Select a step and choose From here, To here or Through to trace one, or shift click connectors and save them. Click a flow in the overview to highlight it; everything else dims and the path animates.
- **Coloured flows**. Select several steps (Shift or Ctrl/Cmd click, or Shift drag) and choose Create flow. It takes the connectors running between those steps, draws them as a wide coloured line and adds the flow to the key on the canvas, which also goes on the slide PNG. Pick the colour when creating it or change it from the pencil in the overview. Click a flow in the key to highlight it, or hover it and press the cross to delete it (undo brings it back).
- **Areas and labels**. The two buttons beside the zoom controls add a highlighted area or a text label. Drag an area by its label and resize it from its edges. With steps selected, Highlight with an area draws one around them. Change the text and colour in the inspector.
- **Times on or off**. The timer button by the zoom controls (or `M`) hides step times, time bars and flow durations, so you can present the shape of a process without the figures. The slide PNG follows it. The totals along the top and bottom stay.
- **Assumptions** (stage 1). Customer, process name, incident volumes and types, rates, and the inputs for each part of the value story. Current and Future effort per run come from the diagrams; type over either (`87`, `1h 27m`, `1.5h`) to use your own figure, and the cross puts the diagram's back. Everything here is saved with the diagram.
- **Time bar**. Length is minutes, scaled to the longest step on the sheet. Solid is time that remains, hatched green is time removed, amber is time added.

## Value

The last stage, Value (`4`), is the value assessment on one sheet. It opens with what manual incident response costs
a year, then tells the value three ways, each of which can be switched off in the assumptions:

- **Productivity gain**: engineering hours reclaimed, full-time engineers' worth of capacity unlocked, and the
  share of every engineer's time returned (needs the number of engineers and hours per FTE).
- **Revenue protection**: revenue protected in core operational time at average trading revenue an hour, and what
  is at stake an hour during peak events (needs average and peak trading revenue, the share of incidents that
  disrupt trading and for how long).
- **Cost savings**: engineering labour removed, plus optional direct cost reductions such as redundant software
  licences or outsourcing, which stay off until you switch them on.

Below them, the PagerDuty Reliability Platform's saving against the investment: break-even, return and payback,
counted on cost savings only. Model detail (cost by incident type, every 10% automated) is folded away at the
bottom. Assumptions start from the incident cost calculator's illustrative figures and are saved with the
diagram; the platform's saving is the share of effort per run the diagram's Future state removes. The inputs are
on the Assumptions stage, so the Value page is results only, with the PagerDuty logo at the bottom left.
On this tab, File > Copy slide image or Export PNG (4K or 8K) saves the sheet as a 16:9 slide in the current theme, and Copy summary
table copies it as Markdown.

## Current and Future are separate

Current is the baseline. In Future you can change it without touching Current: a step or connector you add
exists only in Future, one you remove is only removed from Future (it shows ghosted, and stays in Current),
and moving or tidying in Future gives Future its own layout. Times are already separate per step.
Del removes from the tab you're on; in Current a shared step then exists only in Future. Shift Del, or Delete from
both in the inspector, deletes it from both.

## Step timings

File > Step timings lists every catalogue step with its time now and after automation, what the figure assumes,
and a field to change it. Times are hands-on effort per run and are typed the way you say them: `1s`, `20s`,
`1m 30s`, `15` (minutes) or `1.5h`. The same fields are used in the inspector and the catalogue dialog.

Only what a person does, or what PagerDuty changes, has a time. Signals have none: monitoring detects at the same
rate with or without PagerDuty, and spotting the alert is counted in triage. Decisions are branch points (the
judgement is timed in the step before), waits are elapsed rather than effort, and pipeline machine time (builds,
tests, deploys) is not something PagerDuty speeds up, so all of these stay at 0s. PagerDuty automation takes
seconds (grouping and Event Orchestration about 1s, paging about 5s, an Incident Workflow about 10s, Paige SRE
Agent about 20s). Steps PagerDuty does outright through its integrations drop to seconds: tickets and changes raised and kept in sync
in ServiceNow or Jira, stakeholder and status updates, approvals requested by a workflow, vendor cases opened through
their API, and rollbacks run by Runbook Automation. The PagerDuty section of the catalogue has steps for these
(Ticket or change raised via API, Workflow API action, Automated rollback) to add in Future in place of the manual
step. Judgement keeps its minutes: triage, the fix itself and coordinating a major incident still take people. Change
any of them for a customer; a changed row is marked, and its reset button puts the default back. **Apply to this
diagram** gives steps already on the canvas with the same kind and name the table's times (undo reverts it).

The times you set for built-in steps are saved in `diagrams/timings.json`, which the MCP server reads, so an AI
building a diagram uses your figures. Its instructions say to take times from the catalogue and not to guess
PagerDuty timings.

## Keys

| Key | Action |
| --- | --- |
| `1` / `2` / `3` / `4` | Assumptions / Current state / Future state / Value |
| `T` | Tidy layout |
| `M` | Show or hide times on the diagram (also the timer button by the zoom controls, and Times in Present) |
| `P` | Present: fullscreen with the chrome hidden, `Left`/`Right` step through flows, `Space` flips Current/Future, `Esc` leaves fullscreen and exits |
| `[` | Collapse or open the catalogue (also the button at the top of the catalogue, and the sidebar button at the top left) |
| `/` | Search the catalogue |
| `Ctrl/Cmd Z`, `Shift Z` | Undo, redo |
| `Ctrl/Cmd D` | Duplicate selection |
| `Del` | Remove the selection from the tab showing (a shared step stays on the other tab) |
| `Shift Del` | Delete the selection from both Current and Future |

## Files

- Autosaves to `localStorage`. File menu: export and import JSON, slide exports (title, diagram, key and logo on the stage background, 16:9):
  - **Copy slide image**: a 4K PNG on the clipboard, to paste straight into a deck.
  - **Export PNG, 4K**: 3840 x 2160, the largest Google Slides keeps without shrinking it.
  - **Export PNG, 8K**: 7680 x 4320, for PowerPoint and Keynote (turn off picture compression in PowerPoint). Hidden where a browser caps canvas size.
  - **Export SVG**: vector, sharp at any size in PowerPoint 365 and Keynote. Google Slides does not take SVG.

  It also copies a Markdown summary table, and lets you choose which corner the PagerDuty logo sits in. The logo is pinned to the canvas corner, so it follows when you collapse the catalogue or inspector to give the diagram more room.
- Three themes, designed separately and checked with axe: Dark (neutral graphite sheet, dark glass objects, lime accent), Green (the default: the template's slide 5 near-black to green gradient with waves, translucent white objects with soft shadows, electric lime accent) and Light (light gray sheet, white objects, PD green accent). Auto follows the OS.

## Stack

React, TypeScript, Vite, Tailwind, Radix UI, Framer Motion, `@xyflow/react` for the canvas, `@dagrejs/dagre` for layout, Zustand for state, Phosphor icons. Type is Helvetica Neue with Helvetica and Arial fallbacks, no web fonts to load.

## Let an AI build and edit diagrams (MCP)

PagerDuty Architect ships an MCP server, so Claude (or any MCP client) can create a diagram, tag steps as **AI** or
**Automation**, group steps into coloured flows, add areas and export slides. Diagrams are plain files in
`diagrams/` (set `DWELL_DIR` to move them). The app follows the file live, in both directions.

**Connect it over HTTP (recommended)**

While the app is running (the Mac app, the Go binary, Docker, `npm run dev` or `npm run preview`), its MCP
server is at `http://localhost:5817/mcp`. Nothing is started per session, so clients that launch a fresh
process for every message (Agent SDK apps, some desktop clients) keep the tools from one message to the next.

```sh
claude mcp add --scope user --transport http pagerduty-architect http://localhost:5817/mcp
```

Other clients take the URL as a remote or HTTP server: `{ "type": "http", "url": "http://localhost:5817/mcp" }`.
The endpoint answers only this machine (requests from other machines, and from web pages on other sites, are
refused), and only while the app runs: a closed app shows as an unreachable server, not a started one.

**Or on stdio**

- Claude Code: the repo already has `.mcp.json` (`npx tsx mcp/server.ts`, so run `npm install` first). Open the project and approve the `pagerduty-architect` server.
- Claude Desktop: add this to `claude_desktop_config.json`, with your real path:

```json
{
  "mcpServers": {
    "pagerduty-architect": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "/Users/you/work/pagerduty-architect"
    }
  }
}
```

**See it live**: run `npm run dev`, then File > "Save here and follow the file" (or "Open from the folder",
for example `alert-engagement`). A green "Live" chip appears by the title. Anything the AI writes shows up
on the canvas within a moment, and what you change on the canvas is written back. Undo reverts an AI change.
Live sync works with `npm run dev`, `npm run preview`, the Go binary and the Docker image.

**Tools**

| Tool | What it does |
| --- | --- |
| `list_catalogue` | Ready-made steps with times: incident handling, monitoring tools, CI/CD stages |
| `build_diagram` | Whole diagram in one call: steps, connections, flows, areas, laid out |
| `create_diagram`, `list_diagrams`, `get_diagram`, `delete_diagram` | Manage files, read back steps, times, flows and totals |
| `add_step`, `update_step`, `remove_step` | Edit steps. `lever` is `ai`, `automation` or `none` |
| `set_lever` | Tag several steps as AI or Automation in one go |
| `connect`, `disconnect`, `update_connector` | Connectors, labels (Yes/No on decisions), line style |
| `create_flow`, `update_flow`, `delete_flow` | Named coloured flows that go in the legend |
| `add_area`, `remove_area` | Highlighted areas and labels |
| `auto_layout`, `set_details` | Re-layout, title, subtitle, runs per month, hourly cost |
| `add_catalogue_item`, `remove_catalogue_item` | Your own reusable steps. Saved in `diagrams/catalogue.json`, shared with the app's catalogue both ways |
| `check_diagram` | Loose ends: unconnected steps, one-exit decisions, unlabelled exits, automation steps with no AI/Automation tag, empty flows. The app shows the same list under Checks |
| `export_diagram` | `png` or `svg` slide (png at 7680x4320), `json`, `mermaid` flowchart, or a `markdown` savings table |

Things worth asking for: "Build the release pipeline for our payments service, mark the rollback decision
as automation and the log triage as AI, highlight the happy path in green", or "Export the Future state as a slide".

The PNG export from the MCP server is drawn without a browser, so it is close to the in-app slide but not
pixel identical (no icons). Use File > Export slide PNG in the app when you need the exact one.

## Mac app

Open `PagerDuty-Architect-<version>.dmg` and drag **PagerDuty Architect** to Applications. It is signed and
notarised, so it opens with no warnings. Opening it starts the app and your browser at http://localhost:5817;
it sits in the Dock (click it to reopen the browser) and Quit stops it. Diagrams are kept in
`~/Documents/PagerDuty Architect`, the log is `~/Library/Logs/PagerDuty Architect.log`, and the app menu has
Open in Browser, Show Diagrams Folder and Show Log. For Claude, point the MCP config at the binary inside it:
`"/Applications/PagerDuty Architect.app/Contents/MacOS/dwell"` with args `["mcp"]`.

**Updates.** The app keeps itself up to date with [Sparkle](https://sparkle-project.org): it checks in the
background and offers to install a new version, and the app menu has Check for Updates. It reads
`releases/latest/download/appcast.xml` from this repo, so an update ships when a GitHub release carries both
the disk image and that `appcast.xml`. Updates are signed with an EdDSA key held in the login keychain under
the account `pagerduty-architect`; the app only accepts updates signed with it. Back it up
(`generate_keys --account pagerduty-architect -x <file>`, from Sparkle's `bin/`) and keep the file somewhere safe:
without it, installed copies can't be updated.

`scripts/build-mac.sh` builds it: tests, the universal `dwell`, a small Swift launcher (`mac/Launcher.swift`)
with Sparkle embedded, the icon (`mac/icon.svg`), Developer ID signing, notarisation and stapling of the app and
then the disk image, a Gatekeeper check on a quarantined copy, and a signed `release/appcast.xml`. Without the
certificate it makes an ad-hoc build that only opens on the Mac that built it. It never tags or publishes.
To ship a version: set it in `package.json`, run the script, then
`gh release create v<version> release/PagerDuty-Architect-<version>.dmg release/appcast.xml`.

## One binary (Go)

`scripts/build-go.sh all` builds a single executable per platform in `release/` (about 7 MB, no Node, npm or
Docker needed). It has the web app embedded, serves the diagrams folder with live sync, and includes the MCP
server, so one file does everything above.

```sh
./dwell-darwin-arm64                 # opens http://localhost:5817 in your browser, diagrams in ./diagrams
./dwell-darwin-arm64 mcp             # MCP server on stdio
```

Flags: `--dir` (diagrams folder, or `$DWELL_DIR`; without it `./diagrams`, or `~/Documents/PagerDuty Architect` when the current folder is read-only), `--port`, `--host` (defaults to 127.0.0.1, widen it only on a
network you trust), `--open=false` (skip opening the browser). On macOS, clear the download quarantine once:
`chmod +x dwell-darwin-arm64 && xattr -d com.apple.quarantine dwell-darwin-arm64`.

While it runs, MCP clients can connect to `http://localhost:5817/mcp`. Or start it on stdio instead of the Node server:

```json
{ "mcpServers": { "pagerduty-architect": { "command": "/full/path/to/dwell-darwin-arm64", "args": ["mcp", "--dir", "/full/path/to/diagrams"] } } }
```

Differences from the Node MCP server: `export_diagram` gives `svg`, `json`, `mermaid` and `markdown` (the app's own
Export slide PNG button gives the PNG), and the layout for diagrams built by the AI is a compact layered layout
that is close to, but not identical to, the app's Arrange.

The Go source is in `go/` and uses only the standard library. `go/data` is generated from the TypeScript source
(`scripts/export-go-data.ts`) so the catalogue and sample cannot drift. `cd go && go test ./...` runs its tests.

**Shared catalogue.** Custom steps you add in the app (New catalogue item) are written to
`diagrams/catalogue.json`, and the MCP server reads the same file, so an AI can use your own tools by
`catalogue_id` and anything it adds with `add_catalogue_item` shows up in the app. Times set for built-in steps
in File > Step timings are written to `diagrams/timings.json`, which the MCP server applies to the built-in steps.
Open the app once with the folder reachable and any custom steps and timings already in your browser are merged in.

## Docker

The image is the Go binary and nothing else. Diagrams live in a volume, so they survive the container and
the MCP server on the host can edit the same folder:

```sh
docker compose up --build        # http://localhost:5817, diagrams in ./diagrams
```

`nginx.conf` is no longer used by the image.
