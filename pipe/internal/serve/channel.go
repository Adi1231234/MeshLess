package serve

import (
	"log"
	"net"
	"slices"
	"strings"
	"time"

	"github.com/Adi1231234/meshless/pipe/internal/bridge"
	"github.com/pion/webrtc/v4"
)

// serveChannel joins a data channel to what its label names: "ssh" is the SSH server inside
// this program, "tcp:<port>" is that port on this machine, for the allowed ports only.
func (d *device) serveChannel(dc *webrtc.DataChannel) {
	label := dc.Label()
	port, isTCP := strings.CutPrefix(label, "tcp:")
	if label != "ssh" && !isTCP {
		return // e.g. the client's "ready" channel
	}
	dc.OnOpen(func() {
		raw, err := dc.Detach()
		if err != nil {
			return
		}
		conn, err := d.open(label, port, isTCP)
		if err != nil {
			log.Printf("%s: %v", label, err)
			_ = raw.Close()
			return
		}
		go bridge.Run(dc, raw, conn)
	})
}

func (d *device) open(label, port string, isTCP bool) (net.Conn, error) {
	if isTCP {
		if !slices.Contains(d.cfg.Ports, port) {
			return nil, errRefused
		}
		return net.DialTimeout("tcp", net.JoinHostPort("127.0.0.1", port), 5*time.Second)
	}
	if d.ssh == nil {
		return nil, errRefused
	}
	mine, theirs := net.Pipe()
	go d.ssh.Serve(mine)
	return theirs, nil
}
