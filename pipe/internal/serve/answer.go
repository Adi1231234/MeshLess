package serve

import (
	"errors"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/peer"
	"github.com/pion/webrtc/v4"
)

// answer makes the session a client's offer asks for, and sends the answer.
func (d *device) answer(m hub.Message) error {
	if m.SDP == nil {
		return errors.New("an offer without a session description")
	}
	pc, release, err := d.newSession(m)
	if err != nil {
		return err
	}
	if err := d.negotiate(pc, m); err != nil {
		_ = pc.Close() // its state change takes it off the list
		return err
	}
	release()
	return nil
}

// negotiate takes the client's offer and sends the answer back through the hub.
func (d *device) negotiate(pc *webrtc.PeerConnection, m hub.Message) error {
	if err := pc.SetRemoteDescription(*m.SDP); err != nil {
		return err
	}
	answer, err := pc.CreateAnswer(nil)
	if err != nil {
		return err
	}
	if err := pc.SetLocalDescription(answer); err != nil {
		return err
	}
	return d.send(hub.Message{To: m.From, Type: "answer", Session: m.Session, SDP: pc.LocalDescription()})
}

func (d *device) newSession(m hub.Message) (*webrtc.PeerConnection, func(), error) {
	trickle := func(c webrtc.ICECandidateInit) {
		_ = d.send(hub.Message{To: m.From, Type: "candidate", Session: m.Session, Candidate: &c})
	}
	var pc *webrtc.PeerConnection
	ended := func(s webrtc.PeerConnectionState) {
		if s == webrtc.PeerConnectionStateFailed || s == webrtc.PeerConnectionStateClosed {
			d.mu.Lock()
			delete(d.sessions, m.Session)
			d.mu.Unlock()
			_ = pc.Close()
		}
	}
	pc, release, err := peer.New(m.Session, m.ICE, trickle, ended)
	if err != nil {
		return nil, nil, err
	}
	pc.OnDataChannel(d.serveChannel)
	d.mu.Lock()
	d.sessions[m.Session] = pc
	d.mu.Unlock()
	return pc, release, nil
}
