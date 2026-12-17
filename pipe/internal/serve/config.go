package serve

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// Config is what a device needs: where the hub is, who it is, and which administrator keys may
// run commands. Its own SSH key lives beside the config file. Version is the program's, which
// the hub and SSH clients are told.
type Config struct {
	Hub         string   `json:"hub"`
	ID          string   `json:"id"`
	Token       string   `json:"token"`
	AdminKeys   []string `json:"admin_keys"`
	HostKeyFile string   `json:"-"`
	Version     string   `json:"-"`
}

// LoadConfig reads the JSON config at path.
func LoadConfig(path string) (Config, error) {
	var cfg Config
	data, err := os.ReadFile(path)
	if err == nil {
		err = json.Unmarshal(data, &cfg)
	}
	if err != nil || cfg.Hub == "" || cfg.ID == "" || cfg.Token == "" {
		return cfg, fmt.Errorf("config %q: needs hub, id and token (%v)", path, err)
	}
	cfg.HostKeyFile = filepath.Join(filepath.Dir(path), "ssh_host_ed25519_key")
	return cfg, nil
}
