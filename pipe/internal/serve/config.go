package serve

import (
	"crypto/ed25519"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/keyfile"
)

// Config is what a device needs: where the hub is, who it is, and which administrator keys may
// run commands. A PC has no id until the hub let it in; it signs in with its device key, which
// lives beside the config file with its SSH key. Version is the program's, which the hub and SSH
// clients are told. Fields the file has beyond these (such as an old "token") are ignored.
type Config struct {
	Hub         string   `json:"hub"`
	ID          string   `json:"id"`
	AdminKeys   []string `json:"admin_keys"`
	Path        string   `json:"-"` // the config file, which keep.go writes the id to
	HostKeyFile string   `json:"-"`
	KeyFile     string   `json:"-"` // the device key
	RunsDir     string   `json:"-"` // what is known of the runs (internal/runs)
	Version     string   `json:"-"`
}

// LoadConfig reads the JSON config at path.
func LoadConfig(path string) (Config, error) {
	var cfg Config
	data, err := os.ReadFile(path)
	if err == nil {
		err = json.Unmarshal(data, &cfg)
	}
	if err != nil || cfg.Hub == "" {
		return cfg, fmt.Errorf("config %q: needs at least hub (%v)", path, err)
	}
	cfg.Path = path
	cfg.HostKeyFile = filepath.Join(filepath.Dir(path), "ssh_host_ed25519_key")
	cfg.KeyFile = filepath.Join(filepath.Dir(path), "device_ed25519_key")
	cfg.RunsDir = filepath.Join(filepath.Dir(path), "runs")
	return cfg, nil
}

// Key is the device key, made on first need.
func (c Config) Key() (ed25519.PrivateKey, error) {
	return keyfile.LoadOrCreate(c.KeyFile, "MeshLess device key")
}

// Auth signs in as the device, with its key.
func (c Config) Auth() (hub.Auth, error) {
	key, err := c.Key()
	if err != nil {
		return nil, err
	}
	return hub.Signed(c.Hub, c.ID, key), nil
}
