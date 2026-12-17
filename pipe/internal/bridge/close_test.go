package bridge

import (
	"bytes"
	"io"
	"runtime/pprof"
	"strings"
	"testing"
	"time"

	"github.com/pion/webrtc/v4"
)

// endless is a stream that always has more to send, as a screen helper or a big download
// does, until it is closed.
type endless struct{ closed chan struct{} }

func (e endless) Read(p []byte) (int, error) {
	select {
	case <-e.closed:
		return 0, io.EOF
	default:
		return len(p), nil
	}
}

func (endless) Write(p []byte) (int, error) { return len(p), nil }
func (e endless) Close() error              { close(e.closed); return nil }

// running reports whether any goroutine is in fn, after waiting up to wait for them to leave.
func running(fn string, wait time.Duration) bool {
	for end := time.Now().Add(wait); ; time.Sleep(50 * time.Millisecond) {
		var stacks bytes.Buffer
		_ = pprof.Lookup("goroutine").WriteTo(&stacks, 2)
		if !strings.Contains(stacks.String(), fn) || time.Now().After(end) {
			return strings.Contains(stacks.String(), fn)
		}
	}
}

// A channel can end while it is full (the far side stopped reading): its far end closes it, or
// either peer connection closes (the device closes one whose path failed; a browser tab that
// closes ends its own). Then the side that sends must not wait for room for ever: on a device
// that runs for months, each would keep a goroutine and, through it, the peer connection.
func TestRunEndsWhenAFullChannelEnds(t *testing.T) {
	ways := map[string]func(far io.Closer, pcs [2]*webrtc.PeerConnection){
		"the far end closes it":  func(far io.Closer, _ [2]*webrtc.PeerConnection) { _ = far.Close() },
		"this side's pc closes":  func(_ io.Closer, pcs [2]*webrtc.PeerConnection) { _ = pcs[0].Close() },
		"the far side's pc ends": func(_ io.Closer, pcs [2]*webrtc.PeerConnection) { _ = pcs[1].Close() },
	}
	for way, end := range ways {
		for name, w := range map[string]Window{"live": Live, "bulk": Bulk} {
			t.Run(way+", "+name, func(t *testing.T) {
				dc, near, far, pcs := connected(t)
				ended := make(chan struct{})
				go func() { Run(dc, near, endless{make(chan struct{})}, w); close(ended) }()
				fill(t, dc, w.limit().high())
				end(far, pcs)
				select {
				case <-ended:
				case <-time.After(10 * time.Second):
					t.Fatal("Run did not end")
				}
				if running("bridge.toChannel", 5*time.Second) {
					t.Fatal("the stream's side still waits for room in a channel that ended")
				}
			})
		}
	}
}

// fill waits until more than high waits in dc: the far side reads nothing, so once its receive
// window is full the sender waits for room.
func fill(t *testing.T, dc *webrtc.DataChannel, high uint64) {
	t.Helper()
	for end := time.Now().Add(10 * time.Second); dc.BufferedAmount() <= high; {
		if time.Now().After(end) {
			t.Fatal("the channel never filled")
		}
		time.Sleep(10 * time.Millisecond)
	}
}
