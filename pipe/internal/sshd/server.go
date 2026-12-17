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
)

// Server answers SSH connections handed to it one at a time.
type Server struct {
	config *ssh.ServerConfig
}

// New accepts the given authorized_keys lines and identifies itself with the key at hostKeyPath,
// creating that key on first use, and as "SSH-2.0-MeshLess-pipe_<version>", so a client can tell
// which pipe it reached.
func New(hostKeyPath string, adminKeys []string, version string) (*Server, error) {
	allowed, err := parseKeys(adminKeys)
	if err != nil {
		return nil, err
	}
	if len(allowed) == 0 {
		return nil, errors.New("no administrator keys in the config")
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
	return &Server{config: config}, nil
}

// Serve runs one connection until the client leaves.
func (s *Server) Serve(conn net.Conn) {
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
		go serveSession(ch, reqs)
	}
}

func parseKeys(lines []string) (map[string]bool, error) {
	allowed := map[string]bool{}
	for _, line := range lines {
		key, _, _, _, err := ssh.ParseAuthorizedKey([]byte(line))
		if err != nil {
			return nil, fmt.Errorf("administrator key %q: %w", line, err)
		}
		allowed[string(key.Marshal())] = true
	}
	return allowed, nil
}
