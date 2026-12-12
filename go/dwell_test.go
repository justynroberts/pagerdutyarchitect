package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func f(v float64) *float64 { return &v }

func tmpDir(t *testing.T) {
	t.Helper()
	old := diagramDir
	diagramDir = t.TempDir()
	t.Cleanup(func() { diagramDir = old })
}

func TestSampleRoundTrips(t *testing.T) {
	d := sampleDoc()
	if len(d.Nodes) != 19 || len(d.Edges) == 0 {
		t.Fatalf("sample looks wrong: %d nodes, %d edges", len(d.Nodes), len(d.Edges))
	}
	back, err := parseDoc(d.tidyJSON())
	if err != nil {
		t.Fatal(err)
	}
	a, _ := json.Marshal(d)
	b, _ := json.Marshal(back)
	if !bytes.Equal(a, b) {
		t.Fatal("sample changed after a write and read")
	}
	// Same figures the app shows for the sample.
	s := d.summary()
	if fmtMins(s.Current) != "1h 26m" || fmtMins(s.Future) != "32.2m" {
		t.Fatalf("totals differ from the app: %s now, %s after", fmtMins(s.Current), fmtMins(s.Future))
	}
}

func TestFormatting(t *testing.T) {
	cases := map[float64]string{0.5: "30s", 14: "14m", 1.5: "1.5m", 135: "2h 15m", 60: "1h", 0: "0m", 59.96: "1h"}
	for in, want := range cases {
		if got := fmtMins(in); got != want {
			t.Errorf("fmtMins(%v) = %q, want %q", in, got, want)
		}
	}
	if fmtDelta(-3) != "−3m" || fmtDelta(2) != "+2m" {
		t.Error("fmtDelta")
	}
}

func TestBuildDiagram(t *testing.T) {
	d, err := buildDoc(DiagramSpec{
		Title: "Alerts",
		Steps: []StepSpec{
			{ID: "a", CatalogueID: "in-alert"},
			{ID: "b", CatalogueID: "st-triage", After: "a"},
			{ID: "c", CatalogueID: "au-paige", After: "b", Lever: "ai"},
			{ID: "q", Kind: "decision", Label: "Fixed?", After: "c"},
			{ID: "y", Kind: "output", Label: "Resolved", After: "q"},
			{ID: "n", Kind: "step", Label: "Escalate", After: "q", Current: f(20), Future: f(5), Lever: "automation"},
		},
		Flows: []FlowSpec{{Name: "Happy path", Steps: []string{"a", "y"}}},
		Areas: []AreaSpec{{Label: "AI assisted", Around: []string{"b", "c"}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(d.Nodes) != 6 || len(d.Edges) != 5 || len(d.Flows) != 1 || len(d.Zones) != 1 {
		t.Fatalf("shape: %d nodes %d edges %d flows %d zones", len(d.Nodes), len(d.Edges), len(d.Flows), len(d.Zones))
	}
	if d.edgeBetween("q", "y").Data.Label != "Yes" || d.edgeBetween("q", "n").Data.Label != "No" {
		t.Error("decision exits should be labelled Yes then No")
	}
	// Each state is laid out on its own: in what it shows, flow runs left to right and nothing overlaps.
	for _, mode := range []string{"current", "future"} {
		ids, _ := visibleIn(d, mode)
		at := func(n *Node) Position {
			if mode == "future" && n.Data.FuturePos != nil {
				return *n.Data.FuturePos
			}
			return n.Position
		}
		for _, e := range d.Edges {
			if !ids[e.Source] || !ids[e.Target] || (mode == "current" && e.Data.Presence == "future-only") {
				continue
			}
			if at(d.node(e.Target)).X <= at(d.node(e.Source)).X {
				t.Errorf("%s: left to right broken on %s", mode, e.ID)
			}
		}
		for i := range d.Nodes {
			for j := i + 1; j < len(d.Nodes); j++ {
				p, q := &d.Nodes[i], &d.Nodes[j]
				if !ids[p.ID] || !ids[q.ID] {
					continue
				}
				pp, qq := at(p), at(q)
				dp, dq := dims[p.Data.Kind], dims[q.Data.Kind]
				if pp.X < qq.X+dq[0] && qq.X < pp.X+dp[0] && pp.Y < qq.Y+dq[1] && qq.Y < pp.Y+dp[1] {
					t.Errorf("%s: %s overlaps %s", mode, p.ID, q.ID)
				}
			}
		}
	}
	// The area was drawn round b and c, so it remembers them and has a Future box.
	if z := d.Zones[0]; len(z.Around) != 2 || z.Future == nil {
		t.Errorf("area should remember its steps and fit Future: %+v", z)
	}
	if d.node("c").Data.Lever != "ai" {
		t.Error("lever lost")
	}
}

func TestLayoutHandlesCyclesAndFlip(t *testing.T) {
	d := sampleDoc()
	d.connect("n-done", "n-alert", "", "") // a loop back
	d.autoLayout("TB")
	if d.Direction != "TB" || d.Edges[0].SourceHandle != "b" {
		t.Error("flip did not update handles")
	}
	for _, n := range d.Nodes {
		if n.Position.X < 0 || n.Position.Y < 0 {
			t.Errorf("negative position for %s", n.ID)
		}
	}
}

func TestFlows(t *testing.T) {
	d := sampleDoc()
	fl, err := d.createFlow("Fix", nil, []string{"n-quick", "n-fix", "n-log"}, "#e5558d")
	if err != nil {
		t.Fatal(err)
	}
	n := 0
	for _, e := range d.Edges {
		if contains(e.Data.Flows, fl.ID) {
			n++
		}
	}
	if n != 2 {
		t.Errorf("flow covers %d connectors, want 2", n)
	}
	if _, err := d.createFlow("Bad", nil, []string{"n-alert", "n-log"}, ""); err == nil || !strings.Contains(err.Error(), "Connect them first") {
		t.Errorf("broken path should be refused: %v", err)
	}
	// Skipping the middle still gives one flow.
	if _, err := d.createFlow("Skip", []string{"n-alert", "n-done"}, nil, ""); err != nil {
		t.Errorf("bridge: %v", err)
	}
	if err := d.deleteFlow("Fix"); err != nil {
		t.Fatal(err)
	}
	for _, e := range d.Edges {
		if contains(e.Data.Flows, fl.ID) {
			t.Error("flow still on a connector")
		}
	}
}

func TestStepsByLabelAndErrors(t *testing.T) {
	d := sampleDoc()
	if _, err := d.addStep(StepSpec{Label: "Page the owner", Current: f(5), Future: f(1), After: "Carry out fix"}); err != nil {
		t.Fatal(err)
	}
	if _, err := d.connect("nope", "Carry out fix", "", ""); err == nil || !strings.Contains(err.Error(), `No step "nope"`) {
		t.Errorf("unhelpful error: %v", err)
	}
	if _, err := d.removeStep("n-log"); err != nil {
		t.Fatal(err)
	}
	for _, e := range d.Edges {
		if e.Source == "n-log" || e.Target == "n-log" {
			t.Error("connector left behind")
		}
	}
	if _, err := d.addStep(StepSpec{}); err == nil {
		t.Error("a step with no label should be refused")
	}
}

func TestSVG(t *testing.T) {
	d := sampleDoc()
	for _, mode := range []string{"current", "future"} {
		for _, theme := range []string{"green", "light", "dark"} {
			svg := renderSVG(d, mode, theme)
			if !strings.HasPrefix(svg, "<svg") || !strings.Contains(svg, "Alert engagement") || strings.Count(svg, "<svg")-strings.Count(svg, "</svg>") != 0 {
				t.Fatalf("%s/%s: bad svg", mode, theme)
			}
		}
	}
	if !strings.Contains(renderSVG(d, "future", "green"), ">AI<") {
		t.Error("AI chip missing in the future state")
	}
	if strings.Contains(renderSVG(d, "current", "green"), ">AI<") {
		t.Error("AI chip should only show in the future state")
	}
}

// rpc drives the server the way a client would.
func rpc(t *testing.T, msgs ...string) []map[string]any {
	t.Helper()
	var out bytes.Buffer
	if err := runMCP(strings.NewReader(strings.Join(msgs, "\n")+"\n"), &out); err != nil {
		t.Fatal(err)
	}
	var res []map[string]any
	for _, l := range strings.Split(strings.TrimSpace(out.String()), "\n") {
		if l == "" {
			continue
		}
		var m map[string]any
		if err := json.Unmarshal([]byte(l), &m); err != nil {
			t.Fatalf("bad json line %q", l)
		}
		res = append(res, m)
	}
	return res
}

func call(id int, name string, a any) string {
	b, _ := json.Marshal(M{"jsonrpc": "2.0", "id": id, "method": "tools/call", "params": M{"name": name, "arguments": a}})
	return string(b)
}

func text(r map[string]any) (string, bool) {
	res := r["result"].(map[string]any)
	c := res["content"].([]any)[0].(map[string]any)["text"].(string)
	e, _ := res["isError"].(bool)
	return c, e
}

func TestMCPSession(t *testing.T) {
	tmpDir(t)
	out := rpc(t,
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}`,
		`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
		call(3, "build_diagram", M{"name": "Deploy", "title": "Release", "steps": []M{
			{"id": "a", "catalogue_id": "in-alert"},
			{"id": "b", "catalogue_id": "st-triage", "after": "a"},
			{"id": "c", "kind": "output", "label": "Done", "after": "b"},
		}, "flows": []M{{"name": "Main", "steps": []string{"a", "c"}}}}),
		call(4, "set_lever", M{"diagram": "deploy", "steps": []string{"b"}, "lever": "ai"}),
		call(5, "connect", M{"diagram": "deploy", "from": "zzz", "to": "b"}),
		call(6, "add_step", M{"diagram": "deploy", "label": "X", "current": -3}),
		call(7, "export_diagram", M{"name": "deploy", "format": "svg", "mode": "future"}),
		call(8, "export_diagram", M{"name": "deploy", "format": "png"}),
		call(9, "get_diagram", M{"name": "deploy"}),
		`{"jsonrpc":"2.0","id":10,"method":"nope"}`,
	)
	if len(out) != 10 { // the notification gets no reply
		t.Fatalf("got %d replies, want 10", len(out))
	}
	if out[0]["result"].(map[string]any)["protocolVersion"] != "2025-03-26" {
		t.Error("should echo a supported protocol version")
	}
	if n := len(out[1]["result"].(map[string]any)["tools"].([]any)); n != 24 {
		t.Errorf("%d tools, want 24", n)
	}
	if s, bad := text(out[2]); bad || !strings.Contains(s, "Built deploy") {
		t.Errorf("build: %q", s)
	}
	if s, bad := text(out[3]); bad || !strings.Contains(s, "Tagged b as ai") {
		t.Errorf("lever: %q", s)
	}
	if s, bad := text(out[4]); !bad || !strings.Contains(s, `No step "zzz"`) {
		t.Errorf("bad step should be a readable error: %q", s)
	}
	if s, bad := text(out[5]); !bad || !strings.Contains(s, "negative") {
		t.Errorf("negative time: %q", s)
	}
	if s, bad := text(out[6]); bad || !strings.Contains(s, "deploy-future.svg") {
		t.Errorf("svg: %q", s)
	}
	if _, bad := text(out[7]); !bad {
		t.Error("png should explain it is unavailable")
	}
	if s, _ := text(out[8]); !strings.Contains(s, `"lever": "ai"`) {
		t.Errorf("overview: %q", s)
	}
	if out[9]["error"].(map[string]any)["code"].(float64) != -32601 {
		t.Error("unknown method should be -32601")
	}
	if _, err := os.Stat(diagramDir + "/exports/deploy-future.svg"); err != nil {
		t.Error("export file missing")
	}
}

func TestServerAPI(t *testing.T) {
	tmpDir(t)
	h, _ := newHandler("127.0.0.1:5817")
	srv := httptest.NewServer(h)
	defer srv.Close()
	do := func(method, path, body string) (*http.Response, string) {
		req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		req.Host = "localhost:5817"
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(res.Body)
		res.Body.Close()
		return res, string(b)
	}
	if r, b := do("GET", "/api/diagrams", ""); r.StatusCode != 200 || strings.TrimSpace(b) != "[]" {
		t.Errorf("empty list: %d %q", r.StatusCode, b)
	}
	if r, _ := do("GET", "/api/diagrams/nothing", ""); r.StatusCode != 404 {
		t.Error("missing file should 404")
	}
	if r, _ := do("PUT", "/api/diagrams/mine", `{"hello":1}`); r.StatusCode != 400 {
		t.Error("non-diagram should be refused")
	}
	if r, _ := do("PUT", "/api/diagrams/mine", string(sampleDoc().tidyJSON())); r.StatusCode != 204 {
		t.Error("save failed")
	}
	if r, b := do("GET", "/api/diagrams/mine", ""); r.StatusCode != 200 || !strings.Contains(b, "Alert engagement") {
		t.Error("read back failed")
	}
	if r, _ := do("GET", "/api/diagrams/..%2Fetc%2Fpasswd", ""); r.StatusCode == 200 {
		t.Error("path traversal")
	}
	// A page on another site that points its own name at this machine must be refused.
	req, _ := http.NewRequest("GET", srv.URL+"/api/diagrams", nil)
	req.Host = "evil.example"
	if res, _ := http.DefaultClient.Do(req); res.StatusCode != 403 {
		t.Errorf("rebinding host got %d", res.StatusCode)
	}
	req2, _ := http.NewRequest("PUT", srv.URL+"/api/diagrams/mine", strings.NewReader("x"))
	req2.Header.Set("Content-Type", "text/plain")
	req2.Host = "localhost:5817"
	if res, _ := http.DefaultClient.Do(req2); res.StatusCode != 415 {
		t.Errorf("non-json put got %d", res.StatusCode)
	}
}

func TestCustomCatalogue(t *testing.T) {
	tmpDir(t)
	out := rpc(t,
		call(1, "add_catalogue_item", M{"id": "mo-honeycomb", "kind": "input", "label": "Honeycomb trigger", "tool": "Honeycomb", "current": 2, "future": 0.5, "category": "Monitoring"}),
		call(2, "add_catalogue_item", M{"id": "Bad Id", "kind": "input", "label": "x", "current": 1, "future": 1}),
		call(3, "list_catalogue", M{"query": "honeycomb"}),
		call(4, "build_diagram", M{"name": "h", "steps": []M{{"id": "a", "catalogue_id": "mo-honeycomb"}}}),
		call(5, "remove_catalogue_item", M{"id": "st-triage"}),
		call(6, "remove_catalogue_item", M{"id": "mo-honeycomb"}),
	)
	if s, bad := text(out[0]); bad || !strings.Contains(s, "Saved") {
		t.Errorf("add: %q", s)
	}
	if _, bad := text(out[1]); !bad {
		t.Error("a bad id should be refused")
	}
	if s, _ := text(out[2]); !strings.Contains(s, "mo-honeycomb") {
		t.Errorf("custom item not listed: %q", s)
	}
	if s, bad := text(out[3]); bad {
		t.Errorf("custom catalogue_id not usable: %q", s)
	}
	if _, bad := text(out[4]); !bad {
		t.Error("built-ins must not be removable")
	}
	if _, bad := text(out[5]); bad {
		t.Error("custom item should be removable")
	}
	if len(loadCustom()) != 0 {
		t.Error("catalogue file should be empty again")
	}
}

func TestCheckAndMermaid(t *testing.T) {
	d := blankDoc("t")
	a, _ := d.addStep(StepSpec{Label: "Alert", Kind: "input", Current: f64(1), Future: f64(1)})
	b, _ := d.addStep(StepSpec{Label: "Triage", Kind: "decision", Current: f64(5), Future: f64(1), Lever: "ai"})
	_ = a
	_ = b
	iss := d.checkDiagram()
	if len(iss) == 0 {
		t.Fatal("expected issues for unconnected steps")
	}
	mm := d.mermaid("future")
	if !strings.HasPrefix(mm, "flowchart ") || !strings.Contains(mm, "class s1 ai") {
		t.Errorf("unexpected mermaid:\n%s", mm)
	}
}

func f64(v float64) *float64 { return &v }

func TestResolveDir(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	ro := t.TempDir()
	if err := os.Chmod(ro, 0o555); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.Chmod(ro, 0o755) })

	// Asked for and writable: used as is.
	ok := t.TempDir()
	if got, err := resolveDir(ok); err != nil || got != ok {
		t.Fatalf("writable --dir: got %q, %v", got, err)
	}
	// Asked for and read-only: a clear error, no fallback.
	if _, err := resolveDir(filepath.Join(ro, "diagrams")); err == nil {
		t.Fatal("read-only --dir should fail")
	}
	// Default in a read-only folder: falls back to ~/Documents.
	old := diagramDir
	t.Cleanup(func() { diagramDir = old })
	diagramDir = filepath.Join(ro, "diagrams")
	want := filepath.Join(home, "Documents", "PagerDuty Architect")
	if got, err := resolveDir(""); err != nil || got != want {
		t.Fatalf("read-only default: got %q, %v, want %q", got, err, want)
	}
}

func TestOverridesSurviveAndApply(t *testing.T) {
	d := sampleDoc()
	fut, hours := 20.0, 100.0
	d.Overrides = &Overrides{Future: &fut, HoursPerMonth: &hours}
	d.Commercial = json.RawMessage(`{"customer":"Admiral","incidentsPerYear":130000,"types":[{"id":"t","name":"Quick fix","share":50,"minutes":35}]}`)
	back, err := parseDoc(d.tidyJSON())
	if err != nil {
		t.Fatal(err)
	}
	if back.Overrides == nil || back.Overrides.Future == nil || *back.Overrides.Future != 20 {
		t.Fatal("overrides were dropped on a write and read")
	}
	var c struct {
		Customer string `json:"customer"`
		Types    []any  `json:"types"`
	}
	if err := json.Unmarshal(back.Commercial, &c); err != nil || c.Customer != "Admiral" || len(c.Types) != 1 {
		t.Fatalf("commercial sheet changed on a write and read: %s", back.Commercial)
	}
	s := back.summary()
	if s.Future != 20 || s.HoursPerMonth != 100 || s.ValuePerYear != 100*12*back.RatePerHour {
		t.Fatalf("overrides not applied: %+v", s)
	}
}

func TestNewKindsAndClosestSides(t *testing.T) {
	d := &Doc{App: "dwell", Version: 1, Title: "t", Direction: "LR", RunsPerMonth: 1, RatePerHour: 1}
	add := func(id, kind string, x, y float64) {
		d.Nodes = append(d.Nodes, Node{ID: id, Type: "flow", Position: Position{x, y}, Data: NodeData{Kind: kind, Label: id, Icon: "gear", Presence: "both", Share: 100}})
	}
	add("a", "system", 400, 0)
	add("b", "wait", 0, 0)
	d.Edges = []Edge{{ID: "e", Type: "flow", Source: "a", Target: "b", Data: EdgeData{Presence: "both"}}}
	svg := renderSVG(d, "current", "light")
	if !strings.Contains(svg, `A102 8.5`) || !strings.Contains(svg, `A28 28`) {
		t.Fatal("system and wait outlines missing from the slide")
	}
	// b sits behind a, so the connector leaves a's left side and arrives on b's right: no loop round.
	r := route(&d.Nodes[0], &d.Nodes[1], d.Edges[0], "current", "LR")
	if r.side != "r" || r.end.X != 204 {
		t.Fatalf("expected the short way back, arriving on the right side; got %q at %v", r.side, r.end)
	}
	for _, k := range kinds {
		if _, ok := dims[k]; !ok {
			t.Fatalf("no size for kind %q", k)
		}
	}
}

func TestStaticCaching(t *testing.T) {
	h, _ := newHandler("127.0.0.1:5817")
	srv := httptest.NewServer(h)
	defer srv.Close()
	get := func(p string) *http.Response {
		req, _ := http.NewRequest("GET", srv.URL+p, nil)
		req.Host = "localhost:5817"
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res
	}
	// The page is checked every load, so an update's new script names are always picked up.
	if r := get("/"); r.StatusCode != 200 || r.Header.Get("Cache-Control") != "no-cache" {
		t.Fatalf("page: %d %q", r.StatusCode, r.Header.Get("Cache-Control"))
	}
	// An older page asking for scripts that are gone gets a 404, never the page served as a script.
	if r := get("/assets/index-gone.js"); r.StatusCode != 404 {
		t.Fatalf("missing script: %d %s", r.StatusCode, r.Header.Get("Content-Type"))
	}
	// Unknown app paths still get the app.
	if r := get("/somewhere"); r.StatusCode != 200 || !strings.HasPrefix(r.Header.Get("Content-Type"), "text/html") {
		t.Fatalf("app path: %d", r.StatusCode)
	}
}

func TestLanesForLongConnectors(t *testing.T) {
	// a -> b -> c -> d, plus a -> d skipping two columns: it gets a lane that clears b and c.
	d, err := buildDoc(DiagramSpec{
		Title: "Lanes",
		Steps: []StepSpec{
			{ID: "a", CatalogueID: "in-alert"},
			{ID: "b", CatalogueID: "st-triage", After: "a"},
			{ID: "c", CatalogueID: "st-gather", After: "b"},
			{ID: "d", Kind: "output", Label: "Done", After: "c"},
		},
		Connections: []ConnSpec{{From: "a", To: "d"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	e := d.edgeBetween("a", "d")
	if e.Data.Lanes == nil || e.Data.Lanes.Current == nil || len(e.Data.Lanes.Current.Pts) != 2 {
		t.Fatalf("expected a lane through the two skipped columns: %+v", e.Data.Lanes)
	}
	lane := liveLane(*e, "current", d.node("a").Position, d.node("d").Position)
	if lane == nil {
		t.Fatal("lane should be live while the steps stay put")
	}
	// The lane runs clear of the steps it skips.
	for _, id := range []string{"b", "c"} {
		n := d.node(id)
		y := lane[0][1]
		if y > n.Position.Y && y < n.Position.Y+dims[n.Data.Kind][1] {
			t.Errorf("lane at y=%v runs through %s", y, id)
		}
	}
	// Once a step moves, the connector goes back to the closest sides.
	moved := d.node("d").Position
	moved.Y += 200
	if liveLane(*e, "current", d.node("a").Position, moved) != nil {
		t.Error("lane should drop once a step moves")
	}
}

func TestAreaOfFutureStepsHiddenInCurrent(t *testing.T) {
	d, err := buildDoc(DiagramSpec{
		Title: "Areas",
		Steps: []StepSpec{
			{ID: "a", CatalogueID: "in-alert"},
			{ID: "b", CatalogueID: "st-triage", After: "a"},
			{ID: "n", CatalogueID: "pd-aiops", After: "a", Presence: "future-only"},
		},
		Areas: []AreaSpec{{Label: "New with PagerDuty", Around: []string{"n"}}, {Label: "Today", Around: []string{"b"}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	cur, fut := renderSVG(d, "current", "green"), renderSVG(d, "future", "green")
	if strings.Contains(cur, "New with PagerDuty") || !strings.Contains(cur, "Today") {
		t.Error("in Current, an area of Future-only steps should be left out and the others kept")
	}
	if !strings.Contains(fut, "New with PagerDuty") || !strings.Contains(fut, "Today") {
		t.Error("in Future, both areas should show")
	}
	if len(d.Zones) != 2 {
		t.Error("rendering should not change the document's areas")
	}
}

func TestUpdateCheck(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{{"0.3.10", "0.3.9", true}, {"0.3.9", "0.3.10", false}, {"0.4.0", "0.3.11", true}, {"0.3.11", "0.3.11", false}, {"1.0", "0.9.9", true}} {
		if got := newer(c.a, c.b); got != c.want {
			t.Errorf("newer(%s, %s) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
	h, _ := newHandler("127.0.0.1:5817")
	srv := httptest.NewServer(h)
	defer srv.Close()
	post := func(ct string) int {
		req, _ := http.NewRequest("POST", srv.URL+"/api/update", strings.NewReader("{}"))
		req.Host = "localhost:5817"
		if ct != "" {
			req.Header.Set("Content-Type", ct)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	// A form post from another site is refused before anything runs.
	if code := post("text/plain"); code != http.StatusUnsupportedMediaType {
		t.Errorf("plain post: %d", code)
	}
	// Outside the Mac app there is nothing to install with.
	t.Setenv("PDA_APP", "")
	if code := post("application/json"); code != http.StatusConflict {
		t.Errorf("post outside the app: %d", code)
	}
}

func TestStraightChainsAndHiddenRemoved(t *testing.T) {
	d, err := buildDoc(DiagramSpec{
		Title: "Straight",
		Steps: []StepSpec{
			{ID: "a", CatalogueID: "in-alert"},
			{ID: "b", CatalogueID: "st-triage", After: "a"},
			{ID: "q", CatalogueID: "de-quick", After: "b"},
			{ID: "y", CatalogueID: "st-fix", After: "q", EdgeLabel: "Yes"},
			{ID: "y2", CatalogueID: "sy-logs", After: "y"},
			{ID: "y3", CatalogueID: "do-ticket", After: "y2"},
			{ID: "n", CatalogueID: "st-repair", After: "q", EdgeLabel: "No"},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	mid := func(id string) float64 {
		n := d.node(id)
		return n.Position.Y + dims[n.Data.Kind][1]/2
	}
	// A one-to-one chain of steps of different heights shares one centre line, so its connectors are straight.
	for _, id := range []string{"y2", "y3"} {
		if mid(id) != mid("y") {
			t.Errorf("%s centre %v, want %v", id, mid(id), mid("y"))
		}
	}
	if mid("b") != mid("a") {
		t.Errorf("b centre %v, want %v", mid("b"), mid("a"))
	}

	// Hiding removed steps lays Future out without them: no column left where one was.
	r, err := buildDoc(DiagramSpec{
		Title: "Hidden",
		Steps: []StepSpec{
			{ID: "a", CatalogueID: "in-alert"},
			{ID: "old", CatalogueID: "st-triage", After: "a", Presence: "current-only"},
			{ID: "c", CatalogueID: "st-fix", After: "old"},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	r.arrange("future")
	shown := r.node("c").Data.FuturePos.X - r.node("a").Data.FuturePos.X
	r.HideRemoved = true
	r.arrange("future")
	hidden := r.node("c").Data.FuturePos.X - r.node("a").Data.FuturePos.X
	if hidden >= shown {
		t.Errorf("hidden removed step should close the gap: %v vs %v", hidden, shown)
	}
	if svg := renderSVG(r, "future", "green"); strings.Contains(svg, "Triage alert") {
		t.Error("removed step still drawn in Future")
	}
}

func TestMCPOverHTTP(t *testing.T) {
	tmpDir(t)
	h, _ := newHandler("127.0.0.1:5817")
	srv := httptest.NewServer(h)
	defer srv.Close()
	post := func(body string, hdr map[string]string) (int, string) {
		req, _ := http.NewRequest(http.MethodPost, srv.URL+"/mcp", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		for k, v := range hdr {
			req.Header.Set(k, v)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(b)
	}
	code, body := post(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}`, nil)
	if code != 200 || !strings.Contains(body, `"serverInfo"`) {
		t.Fatalf("initialize: %d %s", code, body)
	}
	if code, _ := post(`{"jsonrpc":"2.0","method":"notifications/initialized"}`, nil); code != http.StatusAccepted {
		t.Errorf("notification: %d, want 202", code)
	}
	code, body = post(`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"build_diagram","arguments":{"name":"web","steps":[{"id":"a","label":"Alert","kind":"input"},{"id":"b","label":"Fix","after":"a"}]}}}`, nil)
	if code != 200 || !strings.Contains(body, "Built web") {
		t.Errorf("tools/call: %d %s", code, body)
	}
	if _, err := os.Stat(diagramDir + "/web.dwell.json"); err != nil {
		t.Error("diagram not written")
	}
	if code, _ := post(`{"jsonrpc":"2.0","id":3,"method":"ping"}`, map[string]string{"Origin": "https://evil.example"}); code != http.StatusForbidden {
		t.Errorf("foreign origin: %d, want 403", code)
	}
	if code, _ := post(`{"jsonrpc":"2.0","id":3,"method":"ping"}`, map[string]string{"Origin": "http://localhost:5817"}); code != 200 {
		t.Errorf("local origin: %d, want 200", code)
	}
	res, _ := http.Get(srv.URL + "/mcp")
	if res.StatusCode != http.StatusMethodNotAllowed {
		t.Errorf("GET: %d, want 405", res.StatusCode)
	}
	res.Body.Close()
}

func TestCatalogueTimesInSeconds(t *testing.T) {
	tmpDir(t)
	out := rpc(t, call(1, "list_catalogue", M{"query": "paige"}))
	if s, bad := text(out[0]); bad || !strings.Contains(s, "0s -> 20s") {
		t.Errorf("list_catalogue should show Paige at 20s: %q", s)
	}
	for _, c := range []struct {
		mins float64
		want string
	}{{1.0 / 60, "1s"}, {1.5, "1m 30s"}, {125, "2h 5m"}, {0, "0s"}} {
		if got := exactDuration(c.mins); got != c.want {
			t.Errorf("exactDuration(%v) = %q, want %q", c.mins, got, c.want)
		}
	}
}

func TestTimingsFile(t *testing.T) {
	tmpDir(t)
	h, _ := newHandler("127.0.0.1:5817")
	srv := httptest.NewServer(h)
	defer srv.Close()
	req, _ := http.NewRequest(http.MethodPut, srv.URL+"/api/timings", strings.NewReader(`{"au-paige":{"current":0,"future":0.5}}`))
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil || res.StatusCode != http.StatusNoContent {
		t.Fatalf("PUT timings: %v %v", err, res.StatusCode)
	}
	out := rpc(t, call(1, "list_catalogue", M{"query": "paige"}))
	if s, _ := text(out[0]); !strings.Contains(s, "0s -> 30s") {
		t.Errorf("list_catalogue should use the user's time for Paige: %q", s)
	}
	// Custom catalogue writes, as an older app makes them, leave the timings alone.
	_ = saveCustom([]CatalogItem{{ID: "c-x", Kind: "step", Label: "X", Icon: "gear", Presence: "both"}})
	if loadTimings()["au-paige"].Future != 0.5 {
		t.Error("timings lost after a catalogue write")
	}
}
