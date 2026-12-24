package serve

import (
	"errors"
	"log"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/peer"
	"github.com/pion/webrtc/v4"
)

var errSessionTaken = errors.New("a session with this id is open already")

// answer makes the session a client's offer asks for, and sends the answer.
func (d *device) answer(m hub.Message) error {
	if m.SDP == nil {
		return errors.New("an offer without a session description")
	}
	offered := time.Now()
	pc, err := d.newSession(m)
	if err != nil {
		return err
	}
	if err := d.negotiate(pc, m); err != nil {
		_ = pc.Close() // its state change takes it off the list
		return err
	}
	log.Printf("%s: answer sent %.1f s after the offer came", m.Session, time.Since(offered).Seconds())
	pc.Release()
	return nil
}

// negotiate takes the client's offer and sends the answer back through the hub.
func (d *device) negotiate(pc *peer.Conn, m hub.Message) error {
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

func (d *device) newSession(m hub.Message) (*peer.Conn, error) {
	trickle := func(c webrtc.ICECandidateInit) error {
		return d.send(hub.Message{To: m.From, Type: "candidate", Session: m.Session, Candidate: &c})
	}
	var pc *peer.Conn
	ended := func(s webrtc.PeerConnectionState) {
		if s == webrtc.PeerConnectionStateFailed || s == webrtc.PeerConnectionStateClosed {
			d.mu.Lock()
			if d.sessions[m.Session] == pc { // not another session's, refused under this id
				delete(d.sessions, m.Session)
			}
			d.mu.Unlock()
			_ = pc.Close()
		}
	}
	pc, err := peer.New(m.Session, m.ICE, trickle, ended)
	if err != nil {
		return nil, err
	}
	report := d.reporter(m.Session)
	pc.OnDataChannel(func(dc *webrtc.DataChannel) { d.serveChannel(dc, report) })
	d.mu.Lock()
	_, taken := d.sessions[m.Session]
	if !taken {
		d.sessions[m.Session] = pc
	}
	d.mu.Unlock()
	if taken { // a second one would take the first's name, and the first, ending, the second's
		_ = pc.Close()
		return nil, errSessionTaken
	}
	return pc, nil
}
