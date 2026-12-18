package serve

import (
	"errors"
	"log"
	"strings"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

var (
	errNoCandidate = errors.New("a candidate message without a candidate")
	errUnknownType = errors.New("a message of a type the device does not know")
)

// handle acts on one message from the hub and returns the error to send back, or nil. Only a
// client hears of an error: the hub's own messages and an error from a client get no answer,
// so two sides can never answer each other's errors in a loop.
func (d *device) handle(m hub.Message) *hub.Message {
	err := d.act(m)
	if err == nil {
		return nil
	}
	log.Printf("%s %s from %q: %v", m.Session, m.Type, m.From, err)
	if !strings.HasPrefix(m.From, "client:") || m.Type == "error" {
		return nil
	}
	return &hub.Message{To: m.From, Type: "error", Session: m.Session, Error: err.Error()}
}

func (d *device) act(m hub.Message) error {
	switch m.Type {
	case "offer":
		return d.answer(m)
	case "candidate":
		if m.Candidate == nil {
			return errNoCandidate
		}
		if pc := d.session(m.Session); pc != nil { // none: the session has just ended
			return pc.AddICECandidate(*m.Candidate)
		}
	case "uninstall":
		d.uninstall(m)
	case "key-registered":
		if m.From == "hub" {
			d.keyTaken()
		}
	case "error": // e.g. "unreachable": a client that has its path stops listening to the hub
		if m.From == "" { // the hub's own, e.g. "bad message" for a key it did not take
			return errors.New(m.Error)
		}
	default:
		return errUnknownType
	}
	return nil
}
