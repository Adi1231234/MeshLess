package hub

import (
	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/pion/webrtc/v4"
)

// Message is one signaling message. The hub routes on To and fills in From.
type Message struct {
	To        string                     `json:"to,omitempty"`
	From      string                     `json:"from,omitempty"`
	Type      string                     `json:"type"`
	Session   string                     `json:"session,omitempty"`
	SDP       *webrtc.SessionDescription `json:"sdp,omitempty"`
	Candidate *webrtc.ICECandidateInit   `json:"candidate,omitempty"`
	ICE       []webrtc.ICEServer         `json:"ice,omitempty"`
	Error     string                     `json:"error,omitempty"`
	// A device's event for the hub's log (docs/protocol.md, "The event log").
	Event  string       `json:"event,omitempty"`
	Detail event.Detail `json:"detail,omitempty"`
	// The hub's answers to a PC asking to join (docs/protocol.md, "Asking to join").
	ID      string `json:"id,omitempty"`      // approved: the device id
	Request string `json:"request,omitempty"` // pending: the request's id
}
