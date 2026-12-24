package forward

import (
	"bytes"
	"context"
	"log"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/pion/webrtc/v4"
)

// Three ways to end without a path in time look the same to the caller without the facts in the
// error. Each runs for the whole of directPathTimeout, against the real device side, whose log says
// each time that it sent its answer.
func TestAFailureToConnectSaysWhatHappened(t *testing.T) {
	var logged bytes.Buffer
	log.SetOutput(&logged)
	t.Cleanup(func() { // once all three have ended
		log.SetOutput(os.Stderr)
		sent := regexp.MustCompile(`: answer sent \d\.\d s after the offer came\n`)
		if n := len(sent.FindAll(logged.Bytes(), -1)); n != 3 {
			t.Errorf("the device logged %d answers sent, want 3:\n%s", n, &logged)
		}
	})
	const sent, received = `candidates sent \d+ \(\d+ host\)`, `received \d+ \(\d+ host\)`
	for name, c := range map[string]struct {
		meddle func(t *testing.T, m *hub.Message) bool
		want   string
	}{
		"the device's messages come too late": {
			func(t *testing.T, m *hub.Message) bool {
				if m.Type == "answer" { // its candidates wait behind it
					pause(t, directPathTimeout+2*time.Second)
				}
				return true
			}, `answer never, ` + sent + `, received 0, ICE new`},
		"the device's answer comes without candidates": {
			func(t *testing.T, m *hub.Message) bool {
				if m.Type == "answer" {
					pause(t, 2*time.Second)
				}
				stripCandidates(m)
				return m.Type != "candidate"
			}, `answer after [2-9]\.\d s, ` + sent + `, received 0, ICE checking`},
		"no path works": {
			func(_ *testing.T, m *hub.Message) bool {
				stripCandidates(m)
				if m.Candidate != nil {
					m.Candidate.Candidate = "candidate:1 1 udp 2130706431 203.0.113.10 9 typ host"
				}
				return true
			}, `answer after \d\.\d s, ` + sent + `, ` + received + `, ICE checking`},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			hubURL := startDevice(t, func(m *hub.Message) bool { return c.meddle(t, m) })
			_, err := connect(context.Background(), hubURL, "t", "pc-1", nil)
			for err != nil && strings.HasSuffix(err.Error(), "not connected to the hub") {
				time.Sleep(100 * time.Millisecond) // the device is still on its way to the hub
				_, err = connect(context.Background(), hubURL, "t", "pc-1", nil)
			}
			t.Log(err)
			want := `^no direct path to the device was found in time \(hub \d\.\d s, ` + c.want + `\)$`
			if err == nil || !regexp.MustCompile(want).MatchString(err.Error()) {
				t.Errorf("got %v, want %s", err, want)
			}
		})
	}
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
