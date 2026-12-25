package peer

import (
	"sync/atomic"
	"testing"

	"github.com/pion/logging"
	"github.com/pion/transport/v5/vnet"
	"github.com/pion/webrtc/v4"
)

// line is a virtual network between two ends that can lose all data while ICE's checks pass.
type line struct {
	t      *testing.T
	router *vnet.Router
	lost   atomic.Bool
}

func newLine(t *testing.T) *line {
	l := &line{t: t}
	var err error
	l.router, err = vnet.NewRouter(&vnet.RouterConfig{CIDR: "192.0.2.0/24",
		LoggerFactory: logging.NewDefaultLoggerFactory()})
	l.must(err)
	l.router.AddChunkFilter(func(c vnet.Chunk) bool {
		check := c.UserData()[0] < 4 // STUN: RFC 7983
		return check || !l.lost.Load()
	})
	return l
}

// end is one side's peer connection, with the settings of a real one.
func (l *line) end() *webrtc.PeerConnection {
	nic, err := vnet.NewNet(&vnet.NetConfig{})
	l.must(err)
	l.must(l.router.AddNet(nic))
	se := settings()
	se.SetNet(nic)
	pc, err := webrtc.NewAPI(webrtc.WithSettingEngine(se)).NewPeerConnection(webrtc.Configuration{})
	l.must(err)
	l.t.Cleanup(func() { _ = pc.Close() })
	return pc
}

// join connects the two and returns what sends a message from the first to the second.
func (l *line) join(from, to *webrtc.PeerConnection) (send func(string)) {
	l.must(l.router.Start())
	l.t.Cleanup(func() { _ = l.router.Stop() })
	dc, err := from.CreateDataChannel("data", nil)
	l.must(err)
	open := make(chan struct{})
	dc.OnOpen(func() { close(open) })
	describe := func(sdp webrtc.SessionDescription, err error, own, other *webrtc.PeerConnection) {
		l.must(err)
		gathered := webrtc.GatheringCompletePromise(own)
		l.must(own.SetLocalDescription(sdp))
		<-gathered
		l.must(other.SetRemoteDescription(*own.LocalDescription()))
	}
	offer, err := from.CreateOffer(nil)
	describe(offer, err, from, to)
	answer, err := to.CreateAnswer(nil)
	describe(answer, err, to, from)
	<-open
	raw, err := dc.Detach()
	l.must(err)
	return func(message string) {
		_, err := raw.Write([]byte(message))
		l.must(err)
	}
}

func (l *line) must(err error) {
	if err != nil {
		l.t.Helper()
		l.t.Fatal(err)
	}
}
