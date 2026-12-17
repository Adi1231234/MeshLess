package sshd

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"io"
	"strings"
	"testing"

	"golang.org/x/crypto/ssh"
)

const badLine = "ssh-ed25519 AAAAnot-base64 typo"

func TestBadLineDoesNotLockOutTheOthers(t *testing.T) {
	logged := captureLog(t)
	_, private, _ := ed25519.GenerateKey(rand.Reader)
	signer, _ := ssh.NewSignerFromKey(private)
	server, err := newServer(t, badLine, string(ssh.MarshalAuthorizedKey(signer.PublicKey())))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := signIn(t, server, signer); err != nil {
		t.Fatalf("the valid key was refused: %v", err)
	}
	if !strings.Contains(logged.String(), "admin_keys[0] skipped") {
		t.Fatalf("log %q does not name the bad line", logged)
	}
	if strings.Contains(logged.String(), "AAAA") {
		t.Fatalf("log %q shows the key", logged)
	}
}

func TestOnlyBadLinesTurnSSHOff(t *testing.T) {
	logged := captureLog(t)
	if _, err := newServer(t, badLine, "", "not a key"); err == nil {
		t.Fatal("ssh is on with no valid key")
	}
	for _, want := range []string{"admin_keys[0]", "admin_keys[1]", "admin_keys[2]"} {
		if !strings.Contains(logged.String(), want) {
			t.Fatalf("log %q misses %s", logged, want)
		}
	}
}

// skSigner signs as a security key would, with the touch flag set or not.
type skSigner struct {
	key     ed25519.PrivateKey
	public  ssh.PublicKey
	touched bool
}

func newSKSigner(t *testing.T, touched bool) *skSigner {
	public, private, _ := ed25519.GenerateKey(rand.Reader)
	wire := ssh.Marshal(struct {
		Name, Key, App string
	}{ssh.KeyAlgoSKED25519, string(public), "ssh:"})
	line := ssh.KeyAlgoSKED25519 + " " + base64.StdEncoding.EncodeToString(wire) + " yubikey"
	key, _, _, _, err := ssh.ParseAuthorizedKey([]byte(line))
	if err != nil {
		t.Fatal(err)
	}
	return &skSigner{key: private, public: key, touched: touched}
}

func (s *skSigner) PublicKey() ssh.PublicKey { return s.public }

func (s *skSigner) Sign(_ io.Reader, data []byte) (*ssh.Signature, error) {
	var flags byte
	if s.touched {
		flags = 1
	}
	app, digest := sha256.Sum256([]byte("ssh:")), sha256.Sum256(data)
	signed := append(append(app[:], flags, 0, 0, 0, 1), digest[:]...)
	return &ssh.Signature{Format: ssh.KeyAlgoSKED25519, Blob: ed25519.Sign(s.key, signed),
		Rest: []byte{flags, 0, 0, 0, 1}}, nil
}

func TestSecurityKeyNeedsATouch(t *testing.T) {
	for _, touched := range []bool{true, false} {
		signer := newSKSigner(t, touched)
		// The option on the line must not waive the touch.
		line := strings.TrimSpace(string(ssh.MarshalAuthorizedKey(signer.public)))
		server, err := newServer(t, "no-touch-required "+line)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := signIn(t, server, signer); (err == nil) != touched {
			t.Fatalf("touched %v: sign-in error %v", touched, err)
		}
	}
}
