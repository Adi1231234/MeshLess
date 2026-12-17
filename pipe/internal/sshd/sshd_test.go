package sshd

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"io"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

func TestServerTellsItsVersion(t *testing.T) {
	if got := string(connect(t).ServerVersion()); got != "SSH-2.0-MeshLess-pipe_v0.0.1" {
		t.Fatalf("server version %q", got)
	}
}

func TestCommandOutputAndExitCode(t *testing.T) {
	session, _ := connect(t).NewSession()
	var out, errOut bytes.Buffer
	session.Stdout, session.Stderr = &out, &errOut
	err := session.Run("echo hello & echo oops 1>&2 & exit 3")
	var exitErr *ssh.ExitError
	if !errors.As(err, &exitErr) || exitErr.ExitStatus() != 3 {
		t.Fatalf("want exit 3, got %v", err)
	}
	if strings.TrimSpace(out.String()) != "hello" || strings.TrimSpace(errOut.String()) != "oops" {
		t.Fatalf("stdout %q, stderr %q", out.String(), errOut.String())
	}
}

func TestInputReachesTheCommand(t *testing.T) {
	session, _ := connect(t).NewSession()
	session.Stdin = strings.NewReader("from stdin\r\n")
	out, err := session.Output("more")
	if err != nil || strings.TrimSpace(string(out)) != "from stdin" {
		t.Fatalf("got %q, %v", out, err)
	}
}

func TestRefusesOtherKeys(t *testing.T) {
	_, admin, _ := ed25519.GenerateKey(rand.Reader)
	adminSigner, _ := ssh.NewSignerFromKey(admin)
	_, other, _ := ed25519.GenerateKey(rand.Reader)
	otherSigner, _ := ssh.NewSignerFromKey(other)
	server, _ := newServer(t, string(ssh.MarshalAuthorizedKey(adminSigner.PublicKey())))
	if _, err := signIn(t, server, otherSigner); err == nil {
		t.Fatal("a key that is not an administrator key got in")
	}
}

func TestFilesRoundTrip(t *testing.T) {
	// A raw channel, since only it shows the exit status a subsystem ends with.
	ch, reqs, err := connect(t).OpenChannel("session", nil)
	if err != nil {
		t.Fatal(err)
	}
	name := struct{ Name string }{"sftp"}
	if ok, err := ch.SendRequest("subsystem", true, ssh.Marshal(&name)); !ok || err != nil {
		t.Fatalf("subsystem refused: %v", err)
	}
	files, err := sftp.NewClientPipe(ch, ch)
	if err != nil {
		t.Fatal(err)
	}
	path := "/" + filepath.ToSlash(filepath.Join(t.TempDir(), "קובץ.txt"))
	want := []byte("שלום, file\n")
	f, err := files.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = f.Write(want)
	_ = f.Close()
	f, err = files.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	got, _ := io.ReadAll(f)
	if !bytes.Equal(got, want) {
		t.Fatalf("got %q", got)
	}
	_ = ch.CloseWrite() // as OpenSSH clients end SFTP: then the server reports how it ended
	for req := range reqs {
		if req.Type == "exit-status" {
			if status := binary.BigEndian.Uint32(req.Payload); status != 0 {
				t.Fatalf("exit status %d", status)
			}
			return
		}
	}
	t.Fatal("the SFTP session ended without an exit status")
}
