package screen

import "github.com/Adi1231234/MeshLess/pipe/internal/screen/clipboard"

// clip answers the viewer's clipboard messages. Its text for the PC (Provide) is not the
// sender's: the viewer's thread puts it on the clipboard (viewer.paste).
func (s *sender) clip(m clipboard.Message) error {
	if !s.clipboard {
		return nil // only a viewer that listed the extension is answered in it
	}
	switch m.Action {
	case clipboard.Caps:
		s.notifies = m.Notifies
	case clipboard.Notify: // new text at the viewer: ask for it
		if m.Text {
			return clipboard.WriteRequest(s.w)
		}
	case clipboard.Request:
		if m.Text && s.pcText != "" {
			return clipboard.WriteProvide(s.w, s.pcText)
		}
	case clipboard.Peek:
		return clipboard.WriteNotify(s.w, s.pcText != "")
	}
	return nil
}

// copied keeps the PC's clipboard text and tells the viewer when it has new text, unless the
// change is quiet (clipboard.Change). The viewer asks for the text itself (Request), so text
// goes only to a viewer that wants it. A clipboard left with no text is not told: a program
// that copies empties the clipboard first (.NET's SetText does), and the viewer would keep its
// own text anyway.
func (s *sender) copied(c clipboard.Change) error {
	s.pcText = c.Text
	if c.Quiet || c.Text == "" || !s.clipboard || !s.notifies {
		return nil
	}
	return clipboard.WriteNotify(s.w, true)
}
