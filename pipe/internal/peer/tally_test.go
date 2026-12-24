package peer

import (
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/pion/webrtc/v4"
)

const (
	host  = "candidate:1 1 udp 2130706431 203.0.113.10 9 typ host"
	srflx = "candidate:2 1 udp 1694498815 203.0.113.11 9 typ srflx raddr 0.0.0.0 rport 9"
	relay = "candidate:3 1 udp 16777215 203.0.113.12 9 typ relay raddr 0.0.0.0 rport 9"
)

func TestTheTallyCountsByType(t *testing.T) {
	var none, some tally
	if got, want := none.String(), "candidates sent 0, received 0"; got != want {
		t.Errorf("got %q, want %q", got, want)
	}
	for _, c := range []string{host, srflx, srflx, relay} {
		some.send(c, nil)
	}
	some.send(host, errors.New("the first"))
	some.send(relay, errors.New("not connected to the hub"))
	// A description names each candidate once for each component, without the prefix.
	inSDP := strings.TrimPrefix(host, "candidate:")
	for _, c := range []string{inSDP, strings.Replace(inSDP, "1 1", "1 2", 1), host, relay, ""} {
		some.receive(c)
	}
	want := "candidates sent 4 (1 host, 2 srflx, 1 relay), failed to send 2 (1 host, 1 relay), " +
		"last error: not connected to the hub, received 2 (1 host, 1 relay)"
	if got := some.String(); got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}

// A send that failed is counted with its reason, and the reason names no address, though the
// error does: both when the socket is closed and when the library kept the error as text only.
func TestAFailedSendIsKeptWithoutAddresses(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if ws, err := (&websocket.Upgrader{}).Upgrade(w, r, nil); err == nil {
			_, _, _ = ws.ReadMessage()
			_ = ws.Close()
		}
	}))
	defer server.Close()
	for name, c := range map[string]struct {
		breakIt func(*websocket.Conn)
		want    string
	}{
		"closed":    {func(ws *websocket.Conn) { _ = ws.Close() }, net.ErrClosed.Error()},
		"timed out": {func(ws *websocket.Conn) { _ = ws.SetWriteDeadline(time.Unix(1, 0)) }, "i/o timeout"},
	} {
		ws, _, err := websocket.DefaultDialer.Dial(strings.Replace(server.URL, "http", "ws", 1), nil)
		if err != nil {
			t.Fatal(err)
		}
		c.breakIt(ws)
		err = ws.WriteMessage(websocket.TextMessage, []byte("x"))
		if err == nil || !strings.Contains(err.Error(), "127.0.0.1") {
			t.Fatalf("%s: %v names no address, so this test shows nothing", name, err)
		}
		pc, err2 := New("s", nil, func(webrtc.ICECandidateInit) error { return err }, nil)
		if err2 != nil {
			t.Fatal(err2)
		}
		pc.held.add(webrtc.ICECandidateInit{Candidate: host})
		pc.Release()
		want := "candidates sent 0, failed to send 1 (1 host), last error: " + c.want + ", received 0, ICE new"
		if got := pc.Facts(); got != want {
			t.Errorf("%s: got %q, want %q", name, got, want)
		}
		if got := pc.detail(webrtc.PeerConnectionStateFailed); got != ", "+want {
			t.Errorf("%s: a failed connection logs %q, want %q", name, got, want)
		}
		_, _ = pc.Close(), ws.Close()
	}
}
