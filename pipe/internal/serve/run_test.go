package serve

import (
	"context"
	"encoding/json"
	"os"
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/hub/hubtest"
)

// wait is the hub's next word on ch, or fails the test after a while.
func wait[T any](t *testing.T, ch <-chan T) T {
	t.Helper()
	select {
	case v := <-ch:
		return v
	case <-time.After(10 * time.Second):
		t.Fatal("the hub heard nothing")
	}
	var none T
	return none
}

// newConfig writes the config fields, with h as the hub, to a new pipe.json and loads it.
func newConfig(t *testing.T, h *hubtest.Hub, fields map[string]any) Config {
	t.Helper()
	fields["hub"] = h.URL
	data, _ := json.Marshal(fields)
	cfg, err := LoadConfig(writeConfig(t, string(data)))
	if err != nil {
		t.Fatal(err)
	}
	cfg.Version = "test"
	return cfg
}

// run runs the device until the test ends.
func run(t *testing.T, cfg Config) {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { Run(ctx, cfg); close(done) }()
	t.Cleanup(func() { cancel(); <-done })
}

// publicKey is the device key's public half as the hub keeps it, made now if it is not yet.
func publicKey(t *testing.T, cfg Config) string {
	t.Helper()
	key, err := cfg.Key()
	if err != nil {
		t.Fatal(err)
	}
	return hub.PublicKey(key)
}

// fileFields is the config file as it is now.
func fileFields(t *testing.T, cfg Config) map[string]any {
	t.Helper()
	fields, err := readFields(cfg)
	if err != nil {
		t.Fatal(err)
	}
	return fields
}

func readFields(cfg Config) (map[string]any, error) {
	data, err := os.ReadFile(cfg.Path)
	fields := map[string]any{}
	if err == nil {
		err = json.Unmarshal(data, &fields)
	}
	return fields, err
}

// eventually waits until the config file passes ok: the pipe writes it after the hub's answer.
// A read can fail while the pipe replaces the file (Windows refuses to open a file being
// replaced), so a failed read is only "not yet".
func eventually(t *testing.T, cfg Config, ok func(map[string]any) bool) {
	t.Helper()
	for end := time.Now().Add(10 * time.Second); time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
		if fields, err := readFields(cfg); err == nil && ok(fields) {
			return
		}
	}
	t.Fatalf("the config file stayed %v", fileFields(t, cfg))
}
