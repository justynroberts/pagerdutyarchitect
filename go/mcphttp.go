package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
)

// MCP over HTTP ("Streamable HTTP", answered as plain JSON). The app is already running a server, so a
// client connects to http://localhost:5817/mcp instead of starting a process of its own for every
// session. It is the same handler as `dwell mcp` on stdio, so the tools behave identically.
//
// Stateless: no session ids and no server-to-client stream, which this server never needs.

var mcpCalls sync.Mutex // tools read and write the diagrams folder; one call at a time, as on stdio

func mcpHandler(listen string) http.HandlerFunc {
	registry := tools()
	return func(w http.ResponseWriter, r *http.Request) {
		// A browser page on another site may reach localhost; refuse it unless the bind was widened on purpose.
		if o := r.Header.Get("Origin"); o != "" {
			u, err := url.Parse(o)
			if err != nil || !allowedHost(u.Host, listen) {
				http.Error(w, "Forbidden origin", http.StatusForbidden)
				return
			}
		}
		if r.Method != http.MethodPost {
			// No server-initiated stream (GET) and no sessions to end (DELETE).
			w.Header().Set("Allow", "POST")
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, 32<<20))
		if err != nil {
			http.Error(w, "Could not read the request", http.StatusBadRequest)
			return
		}
		trimmed := strings.TrimSpace(string(body))
		batch := strings.HasPrefix(trimmed, "[")
		var msgs []json.RawMessage
		if batch {
			err = json.Unmarshal(body, &msgs)
		} else {
			msgs = []json.RawMessage{json.RawMessage(body)}
		}
		if err != nil || len(msgs) == 0 {
			writeJSON(w, http.StatusBadRequest, rpcResp{JSONRPC: "2.0", ID: json.RawMessage("null"), Error: &rpcErr{-32700, "Parse error"}})
			return
		}
		var out []*rpcResp
		for _, m := range msgs {
			var req rpcReq
			if err := json.Unmarshal(m, &req); err != nil {
				out = append(out, &rpcResp{JSONRPC: "2.0", ID: json.RawMessage("null"), Error: &rpcErr{-32700, "Parse error"}})
				continue
			}
			if req.Method == "" {
				continue // a response or notification from the client: nothing to answer
			}
			mcpCalls.Lock()
			resp := handleRPC(req, registry)
			mcpCalls.Unlock()
			if resp != nil {
				out = append(out, resp)
			}
		}
		switch {
		case len(out) == 0:
			w.WriteHeader(http.StatusAccepted) // notifications only
		case batch:
			writeJSON(w, http.StatusOK, out)
		default:
			writeJSON(w, http.StatusOK, out[0])
		}
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}
