package hub

import (
	"context"
	"crypto/ed25519"
	"io"
	"net"
	"net/http"
	"testing"
	"testing/synctest"
	"time"
)

// A hub (or something in between) that takes the connection and then never answers must not hold
// a caller up for good: the service's own context has no deadline.
func TestAHubThatNeverAnswersIsGivenUp(t *testing.T) {
	transport := http.DefaultTransport.(*http.Transport)
	dial := transport.DialContext
	defer func() { transport.DialContext = dial }()
	synctest.Test(t, func(t *testing.T) {
		transport.DialContext = func(context.Context, string, string) (net.Conn, error) {
			ours, theirs := net.Pipe()
			go io.Copy(io.Discard, theirs)
			return ours, nil
		}
		ctx, cancel := context.WithTimeout(t.Context(), 24*time.Hour) // the test's own end
		defer cancel()
		start := time.Now()
		_, key, _ := ed25519.GenerateKey(nil)
		_, err := Dial(ctx, "http://hub.example", "/ws/device?id=pc-1", Signed("http://hub.example", "pc-1", key))
		if took := time.Since(start); err == nil || took > time.Minute {
			t.Fatalf("gave up after %s: %v", took, err)
		}
	})
}
