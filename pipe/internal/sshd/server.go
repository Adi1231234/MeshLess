// Package sshd is the SSH server inside the pipe: it runs commands and serves files as the
// service's own account (SYSTEM on Windows), or runs a command as the person at the screen,
// for the administrator keys in the config only.
// Connections reach it over a data channel, never over a port on the network.
package sshd

import (
	"errors"
	"fmt"
	"log"
	"net"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
)

// Server answers SSH connections handed to it one at a time.
type Server struct {
	config *ssh.ServerConfig
	runs   *runs.Registry
}

// New accepts the given authorized_keys lines and identifies itself with the key at hostKeyPath,
// creating that key on first use, and as "SSH-2.0-MeshLess-pipe_<version>", so a client can tell
// which pipe it reached. Commands that carry a run id are followed in followed.
func New(hostKeyPath string, adminKeys []string, version string, followed *runs.Registry) (*Server, error) {
	allowed := parseKeys(adminKeys)
	if len(allowed) == 0 {
		return nil, errors.New("no valid administrator keys in the config")
	}
	hostKey, err := loadOrCreateHostKey(hostKeyPath)
	if err != nil {
		return nil, err
	}
	config := &ssh.ServerConfig{
		ServerVersion: "SSH-2.0-MeshLess-pipe_" + version,
		PublicKeyCallback: func(_ ssh.ConnMetadata, key ssh.PublicKey) (*ssh.Permissions, error) {
			if allowed[string(key.Marshal())] {
				return nil, nil
			}
			return nil, fmt.Errorf("key %s is not an administrator key", ssh.FingerprintSHA256(key))
		},
	}
	config.AddHostKey(hostKey)
	return &Server{config: config, runs: followed}, nil
}

// Serve runs one connection until the client leaves. What it does goes to report.
func (s *Server) Serve(conn net.Conn, report event.Report) {
	defer conn.Close()
	sc, channels, requests, err := ssh.NewServerConn(conn, s.config)
	if err != nil {
		log.Printf("ssh: %v", err)
		return
	}
	defer sc.Close()
	go ssh.DiscardRequests(requests)
	for nc := range channels {
		if nc.ChannelType() != "session" {
			_ = nc.Reject(ssh.UnknownChannelType, "only sessions are served")
			continue
		}
		ch, reqs, err := nc.Accept()
		if err != nil {
			continue
		}
		go serveSession(ch, reqs, report, s.runs)
	}
}
