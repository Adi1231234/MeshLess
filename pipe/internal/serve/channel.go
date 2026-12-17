package serve

import (
	"errors"
	"io"
	"log"
	"net"

	"github.com/Adi1231234/MeshLess/pipe/internal/bridge"
	"github.com/Adi1231234/MeshLess/pipe/internal/session"
	"github.com/pion/webrtc/v4"
)

var errNoSSH = errors.New("ssh is off on this device: its config has no administrator keys")

// serveChannel joins a data channel to what its label names: "ssh" is the SSH server inside
// this program, "screen" a screen helper started for this viewer (an RFB server, see
// internal/screen).
func (d *device) serveChannel(dc *webrtc.DataChannel) {
	label := dc.Label()
	if label != "ssh" && label != "screen" {
		return // e.g. the client's "ready" channel
	}
	dc.OnOpen(func() {
		raw, err := dc.Detach()
		if err != nil {
			return
		}
		conn, err := d.open(label)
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

func (d *device) open(label string) (io.ReadWriteCloser, error) {
	if label == "screen" {
		return session.StartScreen()
	}
	if d.ssh == nil {
		return nil, errNoSSH
	}
	mine, theirs := net.Pipe()
	go d.ssh.Serve(mine)
	return theirs, nil
}
