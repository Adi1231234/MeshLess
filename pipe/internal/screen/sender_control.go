package screen

// control acts on a message from the viewer that is not input: what it supports, continuous
// updates on or off, and requests for an update.
func (s *sender) control(m message) error {
	switch m.kind {
	case msgEncodings:
		s.resizable, s.copyRect, s.pointers = m.resizable, m.copyRect, m.pointers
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
			return s.send(s.whole(false))
		}
		s.waiting = s.waiting || !s.continuous // incremental requests are ignored meanwhile
	}
	return nil
}
