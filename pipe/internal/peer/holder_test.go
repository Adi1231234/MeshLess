package peer

import (
	"slices"
	"testing"

	"github.com/pion/webrtc/v4"
)

// Candidates found before the offer or answer went out wait for it, then go in their order;
// later ones go at once.
func TestHolderSendsNothingBeforeRelease(t *testing.T) {
	var sent []string
	h := &holder{send: func(c webrtc.ICECandidateInit) { sent = append(sent, c.Candidate) }}
	h.add(webrtc.ICECandidateInit{Candidate: "a"})
	h.add(webrtc.ICECandidateInit{Candidate: "b"})
	if len(sent) != 0 {
		t.Fatalf("sent %q before the description", sent)
	}
	h.release()
	h.add(webrtc.ICECandidateInit{Candidate: "c"})
	if want := []string{"a", "b", "c"}; !slices.Equal(sent, want) {
		t.Fatalf("sent %q, want %q", sent, want)
	}
}
