package hub

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestURLs(t *testing.T) {
	for _, c := range []struct{ base, http, ws string }{
		{"https://hub.example", "https://hub.example/ws/client", "wss://hub.example/ws/client"},
		{"https://hub.example/", "https://hub.example/ws/client", "wss://hub.example/ws/client"},
		{"http://127.0.0.1:8787", "http://127.0.0.1:8787/ws/client", "ws://127.0.0.1:8787/ws/client"},
	} {
		if got := endpoint(c.base, "/ws/client"); got != c.http {
			t.Errorf("endpoint(%q) = %q, want %q", c.base, got, c.http)
		}
		if got := socketURL(c.base, "/ws/client"); got != c.ws {
			t.Errorf("socketURL(%q) = %q, want %q", c.base, got, c.ws)
		}
	}
}

func TestCallSendsTheTokenAndDecodesTheAnswer(t *testing.T) {
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/api/ice" || r.Header.Get("Authorization") != "Bearer secret" {
			http.Error(w, "unexpected "+r.Method+" "+r.URL.Path, http.StatusBadRequest)
			return
		}
		_, _ = w.Write([]byte(`[{"urls":["stun:stun.example:3478"]}]`))
	}))
	defer hub.Close()
	var ice []struct{ URLs []string }
	if err := Call(context.Background(), http.MethodGet, hub.URL, "/api/ice", Bearer("secret"), &ice); err != nil {
		t.Fatal(err)
	}
	if len(ice) != 1 || ice[0].URLs[0] != "stun:stun.example:3478" {
		t.Fatalf("got %+v", ice)
	}
}

func TestCallFailsWhenTheHubRefuses(t *testing.T) {
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
	}))
	defer hub.Close()
	err := Call(context.Background(), http.MethodPost, hub.URL, "/api/uninstalled", Bearer("old"), nil)
	if err == nil || err.Error() != "hub answered 401 Unauthorized" {
		t.Fatalf("got %v", err)
	}
}
