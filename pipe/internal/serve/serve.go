// Package serve is the device side: keep a socket to the hub, answer every offer, and serve each
// data channel that a client opens (see channel.go).
// Peer connections live on their own: a hub that drops does not end a session in progress.
package serve

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/peer"
	"github.com/Adi1231234/MeshLess/pipe/internal/signal"
	"github.com/Adi1231234/MeshLess/pipe/internal/sshd"
	"github.com/pion/webrtc/v4"
)

// Config is what a device needs: where the hub is, who it is, which administrator keys may run
// commands, where its own SSH key lives, and which local ports it serves.
type Config struct {
	Hub         string   `json:"hub"`
	ID          string   `json:"id"`
	Token       string   `json:"token"`
	AdminKeys   []string `json:"admin_keys"`
	HostKeyFile string   `json:"host_key_file"`
	Ports       []string `json:"ports"`
}

type device struct {
	cfg      Config
	ssh      *sshd.Server // nil when the config has no administrator keys
	mu       sync.Mutex
	hub      *signal.Conn
	sessions map[string]*webrtc.PeerConnection
	// uninstalling: the uninstaller is already running (uninstall.go)
	uninstalling bool
}

// Run stays connected to the hub until ctx ends, reconnecting after a failure with a growing pause.
// When ctx ends it closes every direct connection before it returns, so each client hears at once
// that this end is gone (otherwise it notices only after the path has been silent for 25 s).
func Run(ctx context.Context, cfg Config) {
	d := &device{cfg: cfg, sessions: map[string]*webrtc.PeerConnection{}}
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
		conn, err := signal.Dial(ctx, cfg.Hub, "/ws/device?id="+cfg.ID, cfg.Token)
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

func (d *device) listen(ctx context.Context, conn *signal.Conn) {
	go func() { <-ctx.Done(); conn.Close() }()
	for m := range conn.In {
		switch m.Type {
		case "offer":
			if err := d.answer(m); err != nil {
				log.Printf("%s: %v", m.Session, err)
				_ = conn.Send(signal.Message{To: m.From, Type: "error", Session: m.Session, Error: err.Error()})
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

func (d *device) answer(m signal.Message) error {
	pc, release, err := d.newSession(m)
	if err != nil {
		return err
	}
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
	err = d.send(signal.Message{To: m.From, Type: "answer", Session: m.Session, SDP: pc.LocalDescription()})
	release()
	return err
}

func (d *device) newSession(m signal.Message) (*webrtc.PeerConnection, func(), error) {
	trickle := func(c webrtc.ICECandidateInit) {
		_ = d.send(signal.Message{To: m.From, Type: "candidate", Session: m.Session, Candidate: &c})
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
