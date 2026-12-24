package peer

import "github.com/pion/webrtc/v4"

// Conn is a peer connection that counts the candidates it exchanges with the other side.
type Conn struct {
	*webrtc.PeerConnection
	held  holder
	tally tally
}

// Release sends the local candidates, which are held back until then. Call it right after sending
// the offer or answer, so the other side never gets a candidate for a session it does not know yet.
func (c *Conn) Release() { c.held.release() }

// SetRemoteDescription also counts the candidates that the description itself names.
func (c *Conn) SetRemoteDescription(d webrtc.SessionDescription) error {
	if err := c.PeerConnection.SetRemoteDescription(d); err != nil {
		return err
	}
	parsed, err := d.Unmarshal()
	if err != nil {
		return err
	}
	for _, media := range parsed.MediaDescriptions {
		for _, a := range media.Attributes {
			if a.IsICECandidate() {
				c.tally.receive(a.Value)
			}
		}
	}
	return nil
}

// AddICECandidate also counts the candidate.
func (c *Conn) AddICECandidate(found webrtc.ICECandidateInit) error {
	err := c.PeerConnection.AddICECandidate(found)
	if err == nil {
		c.tally.receive(found.Candidate)
	}
	return err
}

// Facts says on one line, without an address, what the search for a path had to work with, e.g.
// "candidates sent 6 (4 host, 2 srflx), received 0, ICE new".
func (c *Conn) Facts() string {
	return c.tally.String() + ", ICE " + c.ICEConnectionState().String()
}

// detail is what the log adds to a state: once connected the candidate pair in use (which
// addresses, and whether relayed), once failed the Facts.
func (c *Conn) detail(s webrtc.PeerConnectionState) string {
	switch s {
	case webrtc.PeerConnectionStateConnected:
		return c.path()
	case webrtc.PeerConnectionStateFailed:
		return ", " + c.Facts()
	default:
		return ""
	}
}

func (c *Conn) path() string {
	pair, err := c.SCTP().Transport().ICETransport().GetSelectedCandidatePair()
	if err != nil || pair == nil {
		return ""
	}
	return " via " + pair.Local.String() + " <-> " + pair.Remote.String()
}
