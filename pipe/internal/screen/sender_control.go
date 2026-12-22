package screen

import "github.com/Adi1231234/MeshLess/pipe/internal/screen/clipboard"

// control acts on a message from the viewer that is not input: what it supports, continuous
// updates on or off, requests for an update, and clipboard messages that want an answer.
func (s *sender) control(m message) error {
	switch m.kind {
	case msgEncodings:
		s.resizable, s.copyRect = m.resizable, m.copyRect
		s.pointers, s.positions = m.pointers, m.positions
		s.extended, s.told = m.extended, false
		s.clipboard = m.clipboard
		if m.clipboard { // the extension asks for this answer to every such SetEncodings
			if err := clipboard.WriteCaps(s.w); err != nil {
				return err
			}
		}
		if m.keycodes {
			if err := writeQEMUKeysAck(s.w); err != nil {
				return err
			}
		}
		if m.continuous && !s.announced { // the spec's way to say the server supports them
			s.announced = true
			return writeEndOfContinuous(s.w)
		}
	case msgContinuous:
		s.continuous = m.enable
		if !m.enable {
			return writeEndOfContinuous(s.w)
		}
	case msgUpdate:
		if !m.incremental && s.shown != nil {
			if s.extended { // the spec's answer to every such request
				if err := s.tell(byServer, layoutOK); err != nil {
					return err
				}
			}
			return s.send(s.whole(false))
		}
		s.waiting = s.waiting || !s.continuous // incremental requests are ignored meanwhile
	case msgClipboard:
		return s.clip(m.clip)
	case msgSetDesktopSize:
		return s.choose(m)
	}
	return nil
}
