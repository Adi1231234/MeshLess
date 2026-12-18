package serve

import (
	"bytes"
	"encoding/json"
	"os"

	"github.com/natefinch/atomic"
)

// keepID writes the id the hub gave this PC into its config file.
func (c Config) keepID(id string) error {
	return c.rewrite(func(fields map[string]json.RawMessage) error {
		value, err := json.Marshal(id)
		fields["id"] = value
		return err
	})
}

// dropToken takes the token out of the config file, once the hub has the device key.
func (c Config) dropToken() error {
	return c.rewrite(func(fields map[string]json.RawMessage) error {
		delete(fields, "token")
		return nil
	})
}

// rewrite changes the config file's fields and keeps all others as they are. The file is
// written whole or not at all: a PC that stops in between keeps the file it had.
func (c Config) rewrite(change func(map[string]json.RawMessage) error) error {
	data, err := os.ReadFile(c.Path)
	if err != nil {
		return err
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(data, &fields); err != nil {
		return err
	}
	if err := change(fields); err != nil {
		return err
	}
	if data, err = json.MarshalIndent(fields, "", "  "); err != nil {
		return err
	}
	return atomic.WriteFile(c.Path, bytes.NewReader(data))
}
