package peer

import (
	"sync"

	"github.com/pion/webrtc/v4"
)

// holder keeps local candidates until release, then sends the kept ones and every later one.
type holder struct {
	mu       sync.Mutex
	released bool
	kept     []webrtc.ICECandidateInit
	send     func(webrtc.ICECandidateInit)
}

func (h *holder) add(c webrtc.ICECandidateInit) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.released {
		h.send(c)
		return
	}
	h.kept = append(h.kept, c)
}

func (h *holder) release() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.released = true
	for _, c := range h.kept {
		h.send(c)
	}
	h.kept = nil
}
