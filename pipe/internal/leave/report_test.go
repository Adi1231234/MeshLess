package leave

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

func TestReportSendsTheDeviceToken(t *testing.T) {
	var got *http.Request
	server := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { got = r }))
	defer server.Close()
	if err := Report(context.Background(), server.URL+"/", "pc 1", hub.Bearer("secret")); err != nil {
		t.Fatal(err)
	}
	if got.Method != http.MethodPost || got.URL.Path != "/api/uninstalled" || got.URL.Query().Get("id") != "pc 1" {
		t.Fatalf("sent %s %s", got.Method, got.URL)
	}
	if got.Header.Get("Authorization") != "Bearer secret" {
		t.Fatalf("Authorization %q", got.Header.Get("Authorization"))
	}
}

func TestReportGivesUpOnAnUnreachableHub(t *testing.T) {
	server := httptest.NewServer(http.NotFoundHandler())
	server.Close() // nothing listens there any more
	if err := Report(context.Background(), server.URL, "pc-1", hub.Bearer("secret")); err == nil {
		t.Fatal("an unreachable hub should be an error")
	}
}
