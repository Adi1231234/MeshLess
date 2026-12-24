package sshd

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"log"
	"net"
	"path/filepath"
	"testing"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
)

// link hands one end of a loopback TCP connection to the server and returns the other end.
// (net.Pipe would not do: both SSH sides write their greeting first, and a pipe holds nothing.)
func link(t *testing.T, server *Server, report event.Report) net.Conn {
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
	go server.Serve(theirs, report)
	return conn
}

// connect starts a server for one fresh administrator key and returns a client signed in with it.
func connect(t *testing.T) *ssh.Client {
	t.Helper()
	return connectReporting(t, func(string, event.Detail) {})
}

func connectReporting(t *testing.T, report event.Report) *ssh.Client {
	t.Helper()
	_, private, _ := ed25519.GenerateKey(rand.Reader)
	signer, _ := ssh.NewSignerFromKey(private)
	server, err := newServer(t, string(ssh.MarshalAuthorizedKey(signer.PublicKey())))
	if err != nil {
		t.Fatal(err)
	}
	client, err := signInReporting(t, server, signer, report)
	if err != nil {
		t.Fatal(err)
	}
	return client
}

// signIn opens a connection to server and signs in with signer.
func signIn(t *testing.T, server *Server, signer ssh.Signer) (*ssh.Client, error) {
	t.Helper()
	return signInReporting(t, server, signer, func(string, event.Detail) {})
}

func signInReporting(t *testing.T, server *Server, signer ssh.Signer, report event.Report) (*ssh.Client, error) {
	t.Helper()
	config := &ssh.ClientConfig{User: "admin", Auth: []ssh.AuthMethod{ssh.PublicKeys(signer)},
		HostKeyCallback: ssh.InsecureIgnoreHostKey()}
	conn, chans, reqs, err := ssh.NewClientConn(link(t, server, report), "device", config)
	if err != nil {
		return nil, err
	}
	client := ssh.NewClient(conn, chans, reqs)
	t.Cleanup(func() { client.Close() })
	return client, nil
}

// captureLog sends the log to a buffer for the rest of the test.
func captureLog(t *testing.T) *bytes.Buffer {
	var buf bytes.Buffer
	before := log.Writer()
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(before) })
	return &buf
}

func newServer(t *testing.T, lines ...string) (*Server, error) {
	return New(filepath.Join(t.TempDir(), "host_key"), lines, "v0.0.1", registry(t))
}

// registry follows the runs of one test's server; nil where the system has none.
func registry(t *testing.T) *runs.Registry {
	r, _ := runs.Open(t.TempDir())
	return r
}
