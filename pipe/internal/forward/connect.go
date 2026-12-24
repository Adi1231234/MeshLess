package forward

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/peer"
	"github.com/google/uuid"
	"github.com/pion/webrtc/v4"
)

// directPathTimeout is how long forward looks for a direct path to a device before it gives up.
// The site sets the same limit itself (site/screen/peer.js); docs/protocol.md (Signaling) names both.
const directPathTimeout = 20 * time.Second

// connectTimeout is how long the whole of connect may take, however slow the hub is. The MCP counts
// on it to hear why there is no connection: it takes a forward still silent some time after this
// for hung (mcp/src/meshless_mcp/forward.py).
const connectTimeout = 40 * time.Second

// connect opens a direct connection to device, signalling through the hub, and returns it once
// its first data channel is open. onState (may be nil) hears every later state change.
func connect(ctx context.Context, hubURL, token, device string,
	onState func(webrtc.PeerConnectionState)) (*webrtc.PeerConnection, error) {
	ctx, cancel := context.WithTimeout(ctx, connectTimeout)
	defer cancel()
	started := time.Now()
	// The hub names the STUN and TURN servers, so both sides use the same ones.
	var ice []webrtc.ICEServer
	if err := hub.Call(ctx, http.MethodGet, hubURL, "/api/ice", hub.Bearer(token), &ice); err != nil {
		return nil, fmt.Errorf("no ICE servers from the hub after %.1f s: %w", time.Since(started).Seconds(), err)
	}
	iceTook := time.Since(started)
	signaling, err := hub.Dial(ctx, hubURL, "/ws/client", hub.Bearer(token))
	if err != nil {
		return nil, fmt.Errorf("no socket to the hub after %.1f s (ICE servers after %.1f s): %w",
			time.Since(started).Seconds(), iceTook.Seconds(), err)
	}
	defer signaling.Close() // signalling is only needed until the path is up
	a := attempt{hub: signaling, to: "device:" + device, session: uuid.NewString(), ice: ice,
		hubTook: time.Since(started)}
	pc, err := peer.New(device, ice, a.trickle, onState)
	if err != nil {
		return nil, err
	}
	if err := a.open(ctx, pc); err != nil {
		_ = pc.Close()
		return nil, err
	}
	log.Printf("%s: connected", device)
	return pc.PeerConnection, nil
}

// attempt is one try to reach a device: the signaling it goes through and the session it is.
type attempt struct {
	hub         *hub.Conn
	to, session string
	ice         []webrtc.ICEServer
	hubTook     time.Duration // naming the ICE servers and opening the socket
}

func (a attempt) trickle(c webrtc.ICECandidateInit) error {
	return a.hub.Send(hub.Message{To: a.to, Type: "candidate", Session: a.session, Candidate: &c})
}

// open sends the offer, then feeds the device's answer and candidates in until the first data
// channel opens, or until directPathTimeout or what is left of connectTimeout has passed.
func (a attempt) open(ctx context.Context, pc *peer.Conn) error {
	opened := make(chan struct{})
	ready, err := pc.CreateDataChannel("ready", nil) // puts the data section in the offer
	if err != nil {
		return err
	}
	ready.OnOpen(func() { close(opened) })
	if err := a.offer(pc); err != nil {
		return err
	}
	pc.Release()
	offered, answer := time.Now(), "never"
	ctx, cancel := context.WithTimeout(ctx, directPathTimeout)
	defer cancel()
	for {
		select {
		case <-opened:
			return nil
		case <-ctx.Done():
			if errors.Is(ctx.Err(), context.Canceled) {
				return ctx.Err()
			}
			return fmt.Errorf("no direct path to the device was found in time (hub %.1f s, answer %s, %s)",
				a.hubTook.Seconds(), answer, pc.Facts())
		case m, ok := <-a.hub.In():
			if !ok {
				return errors.New("the hub closed the connection")
			}
			if err := apply(pc, m); err != nil {
				return err
			}
			if m.Type == "answer" {
				answer = fmt.Sprintf("after %.1f s", time.Since(offered).Seconds())
			}
		}
	}
}

func (a attempt) offer(pc *peer.Conn) error {
	sdp, err := pc.CreateOffer(nil)
	if err != nil {
		return err
	}
	if err := pc.SetLocalDescription(sdp); err != nil {
		return err
	}
	return a.hub.Send(hub.Message{To: a.to, Type: "offer", Session: a.session,
		SDP: pc.LocalDescription(), ICE: a.ice})
}

func apply(pc *peer.Conn, m hub.Message) error {
	switch m.Type {
	case "answer":
		if m.SDP == nil {
			return errors.New("device: an answer without a session description")
		}
		return pc.SetRemoteDescription(*m.SDP)
	case "candidate":
		if m.Candidate != nil {
			return pc.AddICECandidate(*m.Candidate)
		}
	case "error":
		if m.Error == "unreachable" {
			return fmt.Errorf("%s is not connected to the hub", strings.TrimPrefix(m.To, "device:"))
		}
		return fmt.Errorf("device: %s", m.Error)
	}
	return nil
}
