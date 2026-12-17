package serve

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeConfig(t *testing.T, json string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "pipe.json")
	if err := os.WriteFile(path, []byte(json), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestLoadConfigKeepsTheHostKeyBesideIt(t *testing.T) {
	path := writeConfig(t, `{"hub": "https://hub.example", "id": "pc-1", "token": "t", "ports": ["8080"]}`)
	cfg, err := LoadConfig(path)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ID != "pc-1" || len(cfg.Ports) != 1 ||
		cfg.HostKeyFile != filepath.Join(filepath.Dir(path), "ssh_host_ed25519_key") {
		t.Fatalf("got %+v", cfg)
	}
	path = writeConfig(t, `{"hub": "h", "id": "pc-1", "token": "t", "host_key_file": "elsewhere"}`)
	if cfg, _ := LoadConfig(path); cfg.HostKeyFile != "elsewhere" {
		t.Fatalf("host key %q, want the one the config names", cfg.HostKeyFile)
	}
}

func TestLoadConfigNeedsHubIDAndToken(t *testing.T) {
	for _, json := range []string{`{"hub": "h", "id": "pc-1"}`, `not json`} {
		_, err := LoadConfig(writeConfig(t, json))
		if err == nil || !strings.Contains(err.Error(), "needs hub, id and token") {
			t.Errorf("%s: got %v", json, err)
		}
	}
	if _, err := LoadConfig(filepath.Join(t.TempDir(), "missing.json")); err == nil {
		t.Error("a missing config should be an error")
	}
}
