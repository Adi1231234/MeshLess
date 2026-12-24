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
	path := writeConfig(t, `{"hub": "https://hub.example", "id": "pc-1", "admin_keys": ["ssh-ed25519 AAAA"]}`)
	cfg, err := LoadConfig(path)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ID != "pc-1" || len(cfg.AdminKeys) != 1 ||
		cfg.HostKeyFile != filepath.Join(filepath.Dir(path), "ssh_host_ed25519_key") ||
		cfg.RunsDir != filepath.Join(filepath.Dir(path), "runs") {
		t.Fatalf("got %+v", cfg)
	}
}

func TestLoadConfigNeedsOnlyTheHub(t *testing.T) {
	path := writeConfig(t, `{"hub": "https://hub.example"}`)
	cfg, err := LoadConfig(path)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ID != "" || cfg.Path != path ||
		cfg.KeyFile != filepath.Join(filepath.Dir(path), "device_ed25519_key") {
		t.Fatalf("got %+v", cfg)
	}
	for _, json := range []string{`{"id": "pc-1"}`, `not json`} {
		_, err := LoadConfig(writeConfig(t, json))
		if err == nil || !strings.Contains(err.Error(), "needs at least hub") {
			t.Errorf("%s: got %v", json, err)
		}
	}
	if _, err := LoadConfig(filepath.Join(t.TempDir(), "missing.json")); err == nil {
		t.Error("a missing config should be an error")
	}
}
