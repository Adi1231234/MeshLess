package serve

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// Config is what a device needs: where the hub is, who it is, which administrator keys may run
// commands, where its own SSH key lives, and which local ports it serves.
type Config struct {
	Hub         string   `json:"hub"`
	ID          string   `json:"id"`
	Token       string   `json:"token"`
	AdminKeys   []string `json:"admin_keys"`
	HostKeyFile string   `json:"host_key_file"`
	Ports       []string `json:"ports"`
}

// LoadConfig reads the JSON config at path. The SSH host key lives beside it unless the config
// names another file.
func LoadConfig(path string) (Config, error) {
	var cfg Config
	data, err := os.ReadFile(path)
	if err == nil {
		err = json.Unmarshal(data, &cfg)
	}
	if err != nil || cfg.Hub == "" || cfg.ID == "" || cfg.Token == "" {
		return cfg, fmt.Errorf("config %q: needs hub, id and token (%v)", path, err)
	}
	if cfg.HostKeyFile == "" {
		cfg.HostKeyFile = filepath.Join(filepath.Dir(path), "ssh_host_ed25519_key")
	}
	return cfg, nil
}
