// Package forward is the client side: open one direct connection to a device, then carry every
// TCP connection made to a local port over its own data channel to a target on that device:
// "ssh" for the device's SSH server, "screen" for its screen helper, or one of the site's
// "control", "files" and "shell" (docs/protocol.md).
package forward

import (
	"context"
	"errors"
	"fmt"
	"net"
	"sync"

	"github.com/Adi1231234/MeshLess/pipe/internal/bridge"
	"github.com/pion/webrtc/v4"
)

// Config says which device to reach and which of its targets to bring to Listen.
type Config struct {
	Hub, Token, Device, Listen, Target string
}

// Run connects, prints "ready <local address>", and forwards until ctx ends or the path dies.
func Run(ctx context.Context, cfg Config) error {
	failed := make(chan struct{})
	var once sync.Once
	onState := func(s webrtc.PeerConnectionState) {
		if s == webrtc.PeerConnectionStateFailed || s == webrtc.PeerConnectionStateClosed {
			once.Do(func() { close(failed) })
		}
	}
	pc, err := connect(ctx, cfg.Hub, cfg.Token, cfg.Device, onState)
	if err != nil {
		return err
	}
	// A device that closes its end (its service stopping) ends the data side at once; the
	// connection state would show it only once the path has been silent for 25 s.
	pc.SCTP().OnClose(func(error) { once.Do(func() { close(failed) }) })
	defer pc.Close()
	ln, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		return err
	}
	fmt.Println("ready", ln.Addr())
	go func() {
		select {
		case <-ctx.Done():
		case <-failed:
		}
		_ = ln.Close()
	}()
	for {
		conn, err := ln.Accept()
		if err != nil {
			if ctx.Err() != nil {
				return nil
			}
			return errors.New("the direct connection to the device ended")
		}
		go carry(pc, conn, cfg.Target)
	}
}

func carry(pc *webrtc.PeerConnection, conn net.Conn, target string) {
	dc, err := pc.CreateDataChannel(target, nil)
	if err != nil {
		_ = conn.Close()
		return
	}
	dc.OnOpen(func() {
		raw, err := dc.Detach()
		if err != nil {
			_ = conn.Close()
			return
		}
		bridge.Run(dc, raw, conn, bridge.Bulk)
	})
}
