package hub

import "github.com/pion/webrtc/v4"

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
	// The hub's own messages about a device key (docs/protocol.md, "Adding a PC by approval").
	ID        string `json:"id,omitempty"`        // approved: the device id
	Request   string `json:"request,omitempty"`   // pending: the request's id
	Key       string `json:"key,omitempty"`       // register-key: the public key
	Signature string `json:"signature,omitempty"` // register-key: its signature
}
