package forward

import (
	"bytes"
	"context"
	"log"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/pion/webrtc/v4"
)

// Ways to end without a path in time look the same to the caller without the facts in the error.
// Each runs for the whole of its limit, directPathTimeout or, where the hub is slow, connectTimeout,
// against the real device side, whose log says each time that it sent its answer.
func TestAFailureToConnectSaysWhatHappened(t *testing.T) {
	var logged bytes.Buffer
	log.SetOutput(&logged)
	t.Cleanup(func() { // once all have ended
		log.SetOutput(os.Stderr)
		sent := regexp.MustCompile(`: answer sent \d\.\d s after the offer came\n`)
		if n := len(sent.FindAll(logged.Bytes(), -1)); n != 4 {
			t.Errorf("the device logged %d answers sent, want 4:\n%s", n, &logged)
		}
	})
	const noPath = `no direct path to the device was found in time \(hub \d\.\d s, `
	const sent, received = `candidates sent \d+ \(\d+ host\)`, `received \d+ \(\d+ host\)`
	for name, c := range map[string]struct {
		meddle func(t *testing.T, m *hub.Message) bool
		want   string
		slow   map[string]time.Duration // how long the hub holds up what comes for a path
	}{
		"the device's messages come too late": {
			func(t *testing.T, m *hub.Message) bool {
				if m.Type == "answer" { // its candidates wait behind it
					pause(t, directPathTimeout+2*time.Second)
				}
				return true
			}, noPath + `answer never, ` + sent + `, received 0, ICE new\)`, nil},
		"the device's answer comes without candidates": {
			func(t *testing.T, m *hub.Message) bool {
				if m.Type == "answer" {
					pause(t, 2*time.Second)
				}
				stripCandidates(m)
				return m.Type != "candidate"
			}, noPath + `answer after [2-9]\.\d s, ` + sent + `, received 0, ICE checking\)`, nil},
		"no path works": {
			func(_ *testing.T, m *hub.Message) bool {
				stripCandidates(m)
				if m.Candidate != nil {
					m.Candidate.Candidate = "candidate:1 1 udp 2130706431 203.0.113.10 9 typ host"
				}
				return true
			}, noPath + `answer after \d\.\d s, ` + sent + `, ` + received + `, ICE checking\)`, nil},
		"the hub never names the ICE servers": {
			nil, `no ICE servers from the hub after 40\.\d s: .+`,
			map[string]time.Duration{"/api/ice": time.Hour}},
		"the hub is slow and never opens the socket": {
			nil, `no socket to the hub after 40\.\d s \(ICE servers after 25\.\d s\): .+`,
			map[string]time.Duration{"/api/ice": 25 * time.Second, "/ws/client": time.Hour}},
		"the hub is slow and the answer never comes": {
			func(_ *testing.T, m *hub.Message) bool { return !strings.HasPrefix(m.To, "client:") },
			`no direct path to the device was found in time \(hub 25\.\d s, answer never, ` + sent + `, received 0, ICE new\)`,
			map[string]time.Duration{"/api/ice": 15 * time.Second, "/ws/client": 10 * time.Second}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			hubURL := slowed(t, startDevice(t, func(m *hub.Message) bool { return c.meddle(t, m) }), c.slow)
			started := time.Now()
			_, err := connect(context.Background(), hubURL, "t", "pc-1", nil)
			for err != nil && strings.HasSuffix(err.Error(), "not connected to the hub") {
				time.Sleep(100 * time.Millisecond) // the device is still on its way to the hub
				_, err = connect(context.Background(), hubURL, "t", "pc-1", nil)
			}
			took := time.Since(started)
			t.Logf("after %.1f s: %v", took.Seconds(), err)
			if err == nil || !regexp.MustCompile("^"+c.want+"$").MatchString(err.Error()) {
				t.Errorf("got %v, want %s", err, c.want)
			}
			if took > 42*time.Second { // the program that started forward takes it for hung soon after
				t.Errorf("gave up only after %.1f s", took.Seconds())
			}
		})
	}
}

// slowed is the hub at hubURL, holding up each request for as long as delays says for its path.
func slowed(t *testing.T, hubURL string, delays map[string]time.Duration) string {
	target, err := url.Parse(hubURL)
	if err != nil {
		t.Fatal(err)
	}
	hub := httputil.NewSingleHostReverseProxy(target)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		pause(t, delays[r.URL.Path])
		hub.ServeHTTP(w, r)
	}))
	t.Cleanup(server.Close)
	return server.URL
}

// pause waits for d, or until the test is over.
func pause(t *testing.T, d time.Duration) {
	select {
	case <-time.After(d):
	case <-t.Context().Done():
	}
}

// stripCandidates takes out the candidates a description already names.
func stripCandidates(m *hub.Message) {
	if m.SDP != nil {
		sdp := regexp.MustCompile(`a=candidate:.*\r\n`).ReplaceAllString(m.SDP.SDP, "")
		m.SDP = &webrtc.SessionDescription{Type: m.SDP.Type, SDP: sdp}
	}
}
