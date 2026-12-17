package leave

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestReportSendsTheDeviceToken(t *testing.T) {
	var got *http.Request
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { got = r }))
	defer hub.Close()
	if err := Report(context.Background(), hub.URL+"/", "pc 1", "secret"); err != nil {
		t.Fatal(err)
	}
	if got.Method != http.MethodPost || got.URL.Path != "/api/uninstalled" || got.URL.Query().Get("id") != "pc 1" {
		t.Fatalf("sent %s %s", got.Method, got.URL)
	}
	if got.Header.Get("Authorization") != "Bearer secret" {
		t.Fatalf("Authorization %q", got.Header.Get("Authorization"))
	}
}

func TestReportFailsWhenTheHubRefuses(t *testing.T) {
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
	}))
	defer hub.Close()
	if err := Report(context.Background(), hub.URL, "pc-1", "old"); err == nil {
		t.Fatal("a refused report should be an error")
	}
}

func TestReportGivesUpOnAnUnreachableHub(t *testing.T) {
	hub := httptest.NewServer(http.NotFoundHandler())
	hub.Close() // nothing listens there any more
	if err := Report(context.Background(), hub.URL, "pc-1", "secret"); err == nil {
		t.Fatal("an unreachable hub should be an error")
	}
}
