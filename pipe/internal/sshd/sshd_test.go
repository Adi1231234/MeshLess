package sshd

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

// link hands one end of a loopback TCP connection to the server and returns the other end.
// (net.Pipe would not do: both SSH sides write their greeting first, and a pipe holds nothing.)
func link(t *testing.T, server *Server) net.Conn {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	conn, err := net.Dial("tcp", ln.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	// Taken before the listener closes: on Windows, closing it resets a connection not yet taken.
	theirs, err := ln.Accept()
	if err != nil {
		t.Fatal(err)
	}
	go server.Serve(theirs)
	return conn
}

// connect starts a server for one fresh administrator key and returns a client signed in with it.
func connect(t *testing.T) *ssh.Client {
	t.Helper()
	_, private, _ := ed25519.GenerateKey(rand.Reader)
	signer, _ := ssh.NewSignerFromKey(private)
	server, err := New(filepath.Join(t.TempDir(), "host_key"),
		[]string{string(ssh.MarshalAuthorizedKey(signer.PublicKey()))}, "v0.0.1")
	if err != nil {
		t.Fatal(err)
	}
	theirs := link(t, server)
	config := &ssh.ClientConfig{User: "admin", Auth: []ssh.AuthMethod{ssh.PublicKeys(signer)},
		HostKeyCallback: ssh.InsecureIgnoreHostKey()}
	conn, chans, reqs, err := ssh.NewClientConn(theirs, "device", config)
	if err != nil {
		t.Fatal(err)
	}
	client := ssh.NewClient(conn, chans, reqs)
	t.Cleanup(func() { client.Close() })
	return client
}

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
	server, _ := New(filepath.Join(t.TempDir(), "host_key"),
		[]string{string(ssh.MarshalAuthorizedKey(adminSigner.PublicKey()))}, "v0.0.1")
	theirs := link(t, server)
	config := &ssh.ClientConfig{User: "x", Auth: []ssh.AuthMethod{ssh.PublicKeys(otherSigner)},
		HostKeyCallback: ssh.InsecureIgnoreHostKey()}
	if _, _, _, err := ssh.NewClientConn(theirs, "device", config); err == nil {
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
