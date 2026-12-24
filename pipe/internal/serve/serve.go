// Package serve is the device side: keep a socket to the hub, answer every offer, and serve each
// data channel that a client opens (see channel.go). A PC added by approval first asks the hub to
// let it in (join.go).
// Peer connections live on their own: a hub that drops does not end a session in progress.
package serve

import (
	"context"
	"log"
	"net/url"
	"sync"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/leave"
	"github.com/Adi1231234/MeshLess/pipe/internal/netchange"
	"github.com/Adi1231234/MeshLess/pipe/internal/peer"
	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
	"github.com/Adi1231234/MeshLess/pipe/internal/sshd"
)

type device struct {
	cfg      Config         // only Run's goroutine reads and changes it
	ssh      *sshd.Server   // nil when the config has no valid administrator key
	runs     *runs.Registry // nil when it cannot be opened: it then answers why
	mu       sync.Mutex
	hub      *hub.Conn
	sessions map[string]*peer.Conn
	reports  reports
	// startUninstall starts the uninstaller (uninstall.go); uninstalling: it already runs.
	startUninstall func() error
	uninstalling   bool
}

// Run stays connected to the hub until ctx ends, reconnecting as reconnect.go says. When ctx
// ends it closes every direct connection before it returns, so each client hears at once that
// this end is gone (otherwise it notices only after the path has been silent for 25 s).
func Run(ctx context.Context, cfg Config) {
	d := &device{cfg: cfg, sessions: map[string]*peer.Conn{}, startUninstall: leave.Start,
		reports: reports{wake: make(chan struct{}, 1)}}
	defer d.closeSessions()
	go d.sendReports(ctx)
	followed, err := runs.Open(cfg.RunsDir)
	if err != nil {
		log.Printf("runs are off: %v", err)
	}
	d.runs = followed
	if len(cfg.AdminKeys) > 0 {
		server, err := sshd.New(cfg.HostKeyFile, cfg.AdminKeys, cfg.Version, d.runs)
		if err != nil {
			log.Printf("ssh is off: %v", err)
		}
		d.ssh = server
	}
	changed, stop, err := netchange.Watch()
	if err != nil {
		log.Printf("hub: this PC's network changes are not heard, so each wait runs its full length: %v", err)
	}
	defer stop()
	reconnect(ctx, changed, d.connect)
}

// connect is one connection to the hub: asking to join while this PC has no id, else serving as
// the device until the socket ends. up: the socket was open before it ended.
func (d *device) connect(ctx context.Context) (up bool, err error) {
	if d.cfg.ID == "" {
		return d.join(ctx)
	}
	conn, err := d.dial(ctx)
	if err != nil {
		return false, err
	}
	log.Printf("hub: connected as %s via %s", d.cfg.ID, conn.Route())
	d.setHub(conn)
	d.listen(ctx, conn)
	log.Printf("hub: disconnected: %v", conn.Err())
	return true, conn.Err()
}

// dial opens the device's socket, signed in with its key.
func (d *device) dial(ctx context.Context) (*hub.Conn, error) {
	auth, err := d.cfg.Auth()
	if err != nil {
		return nil, err
	}
	path := "/ws/device?" + url.Values{"id": {d.cfg.ID}, "v": {d.cfg.Version}}.Encode()
	return hub.Dial(ctx, d.cfg.Hub, path, auth)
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
