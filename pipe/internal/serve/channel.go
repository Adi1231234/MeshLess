package serve

import (
	"io"
	"log"
	"net"
	"slices"
	"strings"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/bridge"
	"github.com/Adi1231234/MeshLess/pipe/internal/session"
	"github.com/pion/webrtc/v4"
)

// serveChannel joins a data channel to what its label names: "ssh" is the SSH server inside
// this program, "screen" a screen helper started for this viewer (an RFB server, see
// internal/screen), and "tcp:<port>" that port on this machine, for the allowed ports only.
func (d *device) serveChannel(dc *webrtc.DataChannel) {
	label := dc.Label()
	port, isTCP := strings.CutPrefix(label, "tcp:")
	if label != "ssh" && label != "screen" && !isTCP {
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
		window := bridge.Bulk
		if label == "screen" {
			window = bridge.Live
		}
		go bridge.Run(dc, raw, conn, window)
	})
}

func (d *device) open(label, port string, isTCP bool) (io.ReadWriteCloser, error) {
	if label == "screen" {
		return session.StartScreen()
	}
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
