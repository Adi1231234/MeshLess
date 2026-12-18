package sshd

import (
	"github.com/Adi1231234/MeshLess/pipe/internal/keyfile"
	"golang.org/x/crypto/ssh"
)

// loadOrCreateHostKey keeps one ed25519 key per device, so a client can recognise the device.
func loadOrCreateHostKey(path string) (ssh.Signer, error) {
	key, err := keyfile.LoadOrCreate(path, "MeshLess host key")
	if err != nil {
		return nil, err
	}
	return ssh.NewSignerFromKey(key)
}
