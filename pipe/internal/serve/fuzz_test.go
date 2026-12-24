package serve

import (
	"encoding/json"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/peer"
	"github.com/pion/webrtc/v4"
)

// Whatever a client sends through the hub, the device answers it or refuses it: it never
// panics, which would end the service.
func FuzzSignaling(f *testing.F) {
	offer := anOffer(f)
	for _, seed := range []string{
		`{"from":"client:1","type":"offer","session":"s","sdp":` + offer + `}`,
		`{"from":"client:1","type":"offer","session":"s","sdp":{"type":"offer","sdp":"v=0"}}`,
		`{"from":"client:1","type":"candidate","session":"s","candidate":{"candidate":"candidate:1 1 udp 1 203.0.113.10 9 typ host"}}`,
		`{"from":"hub","type":"uninstall"}`,
		`{"type":"error","error":"unreachable"}`,
	} {
		f.Add([]byte(seed))
	}
	f.Fuzz(func(t *testing.T, data []byte) {
		var m hub.Message
		if json.Unmarshal(data, &m) != nil || m.Type == "" { // as the hub socket reads it
			return
		}
		d := &device{sessions: map[string]*peer.Conn{}, startUninstall: func() error { return nil }}
		_ = d.handle(m)
		if pc := d.session(m.Session); pc != nil {
			_ = pc.Close()
		}
	})
}

// anOffer is a client's offer with a data section, as JSON.
func anOffer(f *testing.F) string {
	pc, err := webrtc.NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		f.Fatal(err)
	}
	defer pc.Close()
	if _, err := pc.CreateDataChannel("ready", nil); err != nil {
		f.Fatal(err)
	}
	offer, err := pc.CreateOffer(nil)
	if err != nil {
		f.Fatal(err)
	}
	data, _ := json.Marshal(offer)
	return string(data)
}
