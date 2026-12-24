package serve

import (
	"errors"
	"io"
	"log"
	"net"

	"github.com/Adi1231234/MeshLess/pipe/internal/bridge"
	"github.com/Adi1231234/MeshLess/pipe/internal/control"
	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/files"
	"github.com/Adi1231234/MeshLess/pipe/internal/session"
	"github.com/Adi1231234/MeshLess/pipe/internal/shell"
	"github.com/pion/webrtc/v4"
)

var errNoSSH = errors.New("ssh is off on this device: its config has no valid administrator key")

// channels says, per label, what a data channel is joined to and how much it may queue: only a
// screen is watched live. Other labels are not served (e.g. the client's "ready" channel).
var channels = map[string]bridge.Window{
	"ssh":     bridge.Bulk,
	"screen":  bridge.Live,
	"control": bridge.Bulk,
	"files":   bridge.Bulk,
	"shell":   bridge.Bulk,
}

// serveChannel joins a data channel to what its label names (docs/protocol.md): "ssh" is the
// SSH server inside this program, "screen" a screen helper started for this viewer (an RFB
// server, see internal/screen), "control", "files" and "shell" the site's other tools. What is
// done over it goes to report.
func (d *device) serveChannel(dc *webrtc.DataChannel, report event.Report) {
	label := dc.Label()
	window, ok := channels[label]
	if !ok {
		return
	}
	dc.OnOpen(func() {
		raw, err := dc.Detach()
		if err != nil {
			return
		}
		conn, err := d.open(label, report)
		if err != nil {
			log.Printf("%s: %v", label, err)
			_ = raw.Close()
			return
		}
		go bridge.Run(dc, raw, conn, window)
	})
}

func (d *device) open(label string, report event.Report) (io.ReadWriteCloser, error) {
	switch label {
	case "screen":
		conn, err := session.StartScreen()
		return opened(conn, err, event.ScreenOpened, report)
	case "shell":
		conn, err := shell.Start()
		return opened(conn, err, event.ShellOpened, report)
	case "control":
		return served(func(c net.Conn) { control.Serve(c, report, d.runs) }), nil
	case "files":
		return served(func(c net.Conn) {
			if err := files.Serve(c, report); err != nil {
				log.Printf("files: %v", err)
			}
		}), nil
	}
	if d.ssh == nil {
		return nil, errNoSSH
	}
	return served(func(c net.Conn) { d.ssh.Serve(c, report) }), nil
}

// opened reports name once conn is open.
func opened(conn io.ReadWriteCloser, err error, name string, report event.Report) (io.ReadWriteCloser, error) {
	if err != nil {
		return nil, err
	}
	report(name, nil)
	return conn, nil
}

// served runs serve on one end of a pipe and returns the other, for the data channel.
func served(serve func(net.Conn)) io.ReadWriteCloser {
	mine, theirs := net.Pipe()
	go func() {
		serve(mine)
		_ = mine.Close()
	}()
	return theirs
}
