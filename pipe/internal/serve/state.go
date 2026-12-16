package serve

import (
	"errors"

	"github.com/Adi1231234/meshless/pipe/internal/peer"
	"github.com/Adi1231234/meshless/pipe/internal/signal"
	"github.com/pion/webrtc/v4"
)

var newPeer = peer.New

func (d *device) setHub(conn *signal.Conn) {
	d.mu.Lock()
	d.hub = conn
	d.mu.Unlock()
}

// send goes over whichever hub socket is current, so a reconnect does not strand a session.
func (d *device) send(m signal.Message) error {
	d.mu.Lock()
	conn := d.hub
	d.mu.Unlock()
	if conn == nil {
		return errors.New("not connected to the hub")
	}
	return conn.Send(m)
}

func (d *device) session(id string) *webrtc.PeerConnection {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.sessions[id]
}

var errRefused = errors.New("not served on this device")
