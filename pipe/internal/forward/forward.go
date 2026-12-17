// Package forward is the client side: open one direct connection to a device, then carry every
// TCP connection made to a local port over its own data channel to a target on that device:
// "ssh" for the device's SSH server, or "tcp:<port>" for one of its allowed ports.
package forward

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"sync"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/bridge"
	"github.com/Adi1231234/MeshLess/pipe/internal/peer"
	"github.com/Adi1231234/MeshLess/pipe/internal/signal"
	"github.com/google/uuid"
	"github.com/pion/webrtc/v4"
)

const connectTimeout = 20 * time.Second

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

// connect opens a direct connection to device, signalling through the hub, and returns it once
// its first data channel is open. onState (may be nil) hears every later state change.
func connect(ctx context.Context, hub, token, device string,
	onState func(webrtc.PeerConnectionState)) (*webrtc.PeerConnection, error) {
	ice, err := fetchICE(ctx, hub, token)
	if err != nil {
		return nil, err
	}
	hubConn, err := signal.Dial(ctx, hub, "/ws/client", token)
	if err != nil {
		return nil, err
	}
	defer hubConn.Close() // signalling is only needed until the path is up
	to, session := "device:"+device, uuid.NewString()
	trickle := func(c webrtc.ICECandidateInit) {
		_ = hubConn.Send(signal.Message{To: to, Type: "candidate", Session: session, Candidate: &c})
	}
	pc, release, err := peer.New(device, ice, trickle, onState)
	if err != nil {
		return nil, err
	}
	opened := make(chan struct{})
	ready, err := pc.CreateDataChannel("ready", nil) // puts the data section in the offer
	if err != nil {
		_ = pc.Close()
		return nil, err
	}
	ready.OnOpen(func() { close(opened) })
	if err := offer(pc, hubConn, to, session, ice); err != nil {
		_ = pc.Close()
		return nil, err
	}
	release()
	if err := await(ctx, pc, hubConn, opened); err != nil {
		_ = pc.Close()
		return nil, err
	}
	log.Printf("%s: connected", device)
	return pc, nil
}

func offer(pc *webrtc.PeerConnection, hub *signal.Conn, to, session string, ice []webrtc.ICEServer) error {
	sdp, err := pc.CreateOffer(nil)
	if err != nil {
		return err
	}
	if err := pc.SetLocalDescription(sdp); err != nil {
		return err
	}
	return hub.Send(signal.Message{To: to, Type: "offer", Session: session, SDP: pc.LocalDescription(), ICE: ice})
}
