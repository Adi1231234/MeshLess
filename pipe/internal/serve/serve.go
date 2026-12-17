// Package serve is the device side: keep a socket to the hub, answer every offer, and serve each
// data channel that a client opens (see channel.go).
// Peer connections live on their own: a hub that drops does not end a session in progress.
package serve

import (
	"context"
	"errors"
	"log"
	"net/url"
	"sync"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/leave"
	"github.com/Adi1231234/MeshLess/pipe/internal/peer"
	"github.com/Adi1231234/MeshLess/pipe/internal/sshd"
	"github.com/pion/webrtc/v4"
)

type device struct {
	cfg      Config
	ssh      *sshd.Server // nil when the config has no administrator keys
	mu       sync.Mutex
	hub      *hub.Conn
	sessions map[string]*webrtc.PeerConnection
	// startUninstall starts the uninstaller (uninstall.go); uninstalling: it already runs.
	startUninstall func() error
	uninstalling   bool
}

// Run stays connected to the hub until ctx ends, reconnecting after a failure with a growing pause.
// When ctx ends it closes every direct connection before it returns, so each client hears at once
// that this end is gone (otherwise it notices only after the path has been silent for 25 s).
func Run(ctx context.Context, cfg Config) {
	d := &device{cfg: cfg, sessions: map[string]*webrtc.PeerConnection{}, startUninstall: leave.Start}
	defer d.closeSessions()
	if len(cfg.AdminKeys) > 0 {
		server, err := sshd.New(cfg.HostKeyFile, cfg.AdminKeys)
		if err != nil {
			log.Printf("ssh is off: %v", err)
		}
		d.ssh = server
	}
	pause := time.Second
	for ctx.Err() == nil {
		conn, err := hub.Dial(ctx, cfg.Hub, "/ws/device?id="+url.QueryEscape(cfg.ID), cfg.Token)
		if err != nil {
			log.Printf("hub: %v (again in %s)", err, pause)
			select {
			case <-ctx.Done():
			case <-time.After(pause):
			}
			pause = min(pause*2, time.Minute)
			continue
		}
		log.Printf("hub: connected as %s", cfg.ID)
		pause = time.Second
		d.setHub(conn)
		d.listen(ctx, conn)
	}
}

func (d *device) listen(ctx context.Context, conn *hub.Conn) {
	stop := context.AfterFunc(ctx, conn.Close)
	defer stop()
	for m := range conn.In() {
		switch m.Type {
		case "offer":
			if err := d.answer(m); err != nil {
				log.Printf("%s: %v", m.Session, err)
				_ = conn.Send(hub.Message{To: m.From, Type: "error", Session: m.Session, Error: err.Error()})
			}
		case "candidate":
			if pc := d.session(m.Session); pc != nil && m.Candidate != nil {
				_ = pc.AddICECandidate(*m.Candidate)
			}
		case "uninstall":
			d.uninstall(m)
		}
	}
	log.Printf("hub: disconnected")
}

func (d *device) answer(m hub.Message) error {
	if m.SDP == nil {
		return errors.New("an offer without a session description")
	}
	pc, release, err := d.newSession(m)
	if err != nil {
		return err
	}
	if err := d.negotiate(pc, m); err != nil {
		_ = pc.Close() // its state change takes it off the list
		return err
	}
	release()
	return nil
}

// negotiate takes the client's offer and sends the answer back through the hub.
func (d *device) negotiate(pc *webrtc.PeerConnection, m hub.Message) error {
	if err := pc.SetRemoteDescription(*m.SDP); err != nil {
		return err
	}
	answer, err := pc.CreateAnswer(nil)
	if err != nil {
		return err
	}
	if err := pc.SetLocalDescription(answer); err != nil {
		return err
	}
	return d.send(hub.Message{To: m.From, Type: "answer", Session: m.Session, SDP: pc.LocalDescription()})
}

func (d *device) newSession(m hub.Message) (*webrtc.PeerConnection, func(), error) {
	trickle := func(c webrtc.ICECandidateInit) {
		_ = d.send(hub.Message{To: m.From, Type: "candidate", Session: m.Session, Candidate: &c})
	}
	var pc *webrtc.PeerConnection
	ended := func(s webrtc.PeerConnectionState) {
		if s == webrtc.PeerConnectionStateFailed || s == webrtc.PeerConnectionStateClosed {
			d.mu.Lock()
			delete(d.sessions, m.Session)
			d.mu.Unlock()
			_ = pc.Close()
		}
	}
	pc, release, err := peer.New(m.Session, m.ICE, trickle, ended)
	if err != nil {
		return nil, nil, err
	}
	pc.OnDataChannel(d.serveChannel)
	d.mu.Lock()
	d.sessions[m.Session] = pc
	d.mu.Unlock()
	return pc, release, nil
}
