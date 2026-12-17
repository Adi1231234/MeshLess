// Package serve is the device side: keep a socket to the hub, answer every offer, and serve each
// data channel that a client opens (see channel.go).
// Peer connections live on their own: a hub that drops does not end a session in progress.
package serve

import (
	"context"
	"log"
	"net/url"
	"sync"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/leave"
	"github.com/Adi1231234/MeshLess/pipe/internal/sshd"
	"github.com/pion/webrtc/v4"
)

type device struct {
	cfg      Config
	ssh      *sshd.Server // nil when the config has no valid administrator key
	mu       sync.Mutex
	hub      *hub.Conn
	sessions map[string]*webrtc.PeerConnection
	// startUninstall starts the uninstaller (uninstall.go); uninstalling: it already runs.
	startUninstall func() error
	uninstalling   bool
}

// Run stays connected to the hub until ctx ends, reconnecting as retry.go says. When ctx ends it
// closes every direct connection before it returns, so each client hears at once that this end
// is gone (otherwise it notices only after the path has been silent for 25 s).
func Run(ctx context.Context, cfg Config) {
	d := &device{cfg: cfg, sessions: map[string]*webrtc.PeerConnection{}, startUninstall: leave.Start}
	defer d.closeSessions()
	if len(cfg.AdminKeys) > 0 {
		server, err := sshd.New(cfg.HostKeyFile, cfg.AdminKeys, cfg.Version)
		if err != nil {
			log.Printf("ssh is off: %v", err)
		}
		d.ssh = server
	}
	path := "/ws/device?" + url.Values{"id": {cfg.ID}, "v": {cfg.Version}}.Encode()
	var pause time.Duration
	for ctx.Err() == nil {
		conn, err := hub.Dial(ctx, cfg.Hub, path, cfg.Token)
		if err == nil {
			log.Printf("hub: connected as %s via %s", cfg.ID, conn.Route())
			d.setHub(conn)
			d.listen(ctx, conn)
			err = conn.Err()
		}
		up := conn != nil
		if up {
			log.Printf("hub: disconnected: %v", err)
		}
		next := nextPause(err, up, pause)
		if next > 0 && next != pause { // the same wait again is not logged again
			log.Printf("hub: %v (again in %s)", err, next)
		}
		pause = next
		select {
		case <-ctx.Done():
		case <-time.After(pause):
		}
	}
}

// listen acts on the hub's messages until its socket ends.
func (d *device) listen(ctx context.Context, conn *hub.Conn) {
	stop := context.AfterFunc(ctx, conn.Close)
	defer stop()
	for m := range conn.In() {
		if reply := d.handle(m); reply != nil {
			_ = conn.Send(*reply)
		}
	}
}
