package forward

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"io"
	"log"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/serve"
	"golang.org/x/crypto/ssh"
)

// A device runs for months: sessions that come and go leave nothing behind, neither
// goroutines nor (on Windows) handles. The process grows its threads and pools for the first
// hundred or so (measured: handles level off by then), so what counts is the growth over the
// second half of the sessions against the first. MESHLESS_SOAK=1 runs 200 of them instead of 20.
func TestSessionsLeaveNothingBehind(t *testing.T) {
	// A short run is still warming up its threads (see above): it checks goroutines only.
	cycles, handleSlack := 20, math.MaxInt32
	if os.Getenv("MESHLESS_SOAK") != "" {
		cycles, handleSlack = 200, 30
	}
	log.SetOutput(io.Discard) // a line per state change of every session
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	hubURL := startDevice(t, nil)
	var g, h [2]int
	for half := range 2 {
		for i := range cycles / 2 {
			session(t, hubURL, i)
		}
		g[half], h[half] = settled(g[0]+3, h[0]+handleSlack, 3*time.Second+time.Duration(half)*time.Minute)
	}
	t.Logf("after %d and %d sessions: goroutines %v, handles %v", cycles/2, cycles, g, h)
	if g[1] > g[0]+3 || h[1] > h[0]+handleSlack {
		t.Fatalf("%d sessions left %d goroutines and %d handles", cycles/2, g[1]-g[0], h[1]-h[0])
	}
}

// startDevice runs the device side against a hub in this process and returns the hub.
func startDevice(t *testing.T, meddle func(*hub.Message) bool) string {
	hub := newFakeHub(t, meddle)
	_, private, _ := ed25519.GenerateKey(rand.Reader)
	signer, _ := ssh.NewSignerFromKey(private)
	dir := t.TempDir()
	cfg := serve.Config{Hub: hub.URL, ID: "pc-1", Version: "test",
		AdminKeys:   []string{string(ssh.MarshalAuthorizedKey(signer.PublicKey()))},
		HostKeyFile: filepath.Join(dir, "host_key"), KeyFile: filepath.Join(dir, "device_key")}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { serve.Run(ctx, cfg); close(done) }()
	t.Cleanup(func() { cancel(); <-done })
	return hub.URL
}

// session connects, reads the SSH server's greeting on an "ssh" channel, and leaves: closing
// the channel first, or (odd ones) only the connection.
func session(t *testing.T, hubURL string, i int) {
	t.Helper()
	var pc, err = connect(context.Background(), hubURL, "t", "pc-1", nil)
	for tries := 0; err != nil && tries < 50; tries++ { // the device may not be at the hub yet
		time.Sleep(100 * time.Millisecond)
		pc, err = connect(context.Background(), hubURL, "t", "pc-1", nil)
	}
	if err != nil {
		t.Fatal(err)
	}
	defer pc.Close()
	dc, err := pc.CreateDataChannel("ssh", nil)
	if err != nil {
		t.Fatal(err)
	}
	greeted := make(chan error, 1)
	dc.OnOpen(func() {
		raw, err := dc.Detach()
		if err == nil {
			_, err = raw.Read(make([]byte, 64*1024)) // one whole message
			if i%2 == 0 {
				_ = raw.Close()
			}
		}
		greeted <- err
	})
	select {
	case err := <-greeted:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("no greeting from the SSH server")
	}
}

// settled waits up to wait for the goroutine and handle counts to come down to at most the
// given ones, and returns what they are then.
func settled(goroutines, handles int, wait time.Duration) (int, int) {
	for end := time.Now().Add(wait); ; time.Sleep(500 * time.Millisecond) {
		g, h := runtime.NumGoroutine(), handleCount()
		if (g <= goroutines && h <= handles) || time.Now().After(end) {
			return g, h
		}
	}
}
