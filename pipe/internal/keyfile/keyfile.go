// Package keyfile keeps a PC's own ed25519 keys (the SSH host key, the device key) in files of
// their own, made on first need. Their folder is readable by SYSTEM and administrators only (the
// installer sets that, and a new file takes it from the folder); a key is never logged.
package keyfile

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/pem"
	"errors"
	"fmt"
	"io/fs"
	"os"

	"github.com/natefinch/atomic"
	"golang.org/x/crypto/ssh"
)

// LoadOrCreate is the key in the file at path, made and written there (as an OpenSSH private
// key, named comment) when there is none. The file is written whole or not at all, so a key
// that was half written can never be mistaken for one in use.
func LoadOrCreate(path, comment string) (ed25519.PrivateKey, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return create(path, comment)
	}
	if err != nil {
		return nil, err
	}
	raw, err := ssh.ParseRawPrivateKey(data)
	if err != nil {
		return nil, fmt.Errorf("key %q: %w", path, err)
	}
	if key, ok := raw.(*ed25519.PrivateKey); ok {
		return *key, nil
	}
	return nil, fmt.Errorf("key %q: not an ed25519 key", path)
}

func create(path, comment string) (ed25519.PrivateKey, error) {
	_, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	block, err := ssh.MarshalPrivateKey(key, comment)
	if err != nil {
		return nil, err
	}
	return key, atomic.WriteFile(path, bytes.NewReader(pem.EncodeToMemory(block)))
}
