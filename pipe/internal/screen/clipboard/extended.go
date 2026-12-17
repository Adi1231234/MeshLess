// Package clipboard shares text between the PC's clipboard and the viewer's. On the wire it is
// RFB's Extended Clipboard (rfbproto, "Extended Clipboard Pseudo-Encoding"), which carries UTF-8
// where the original ClientCutText and ServerCutText carry only ISO 8859-1, and which noVNC
// uses whenever the server offers it. On Windows, watch_windows.go is the clipboard itself.
package clipboard

// Encoding is the pseudo-encoding a viewer lists to say it speaks the extended messages
// (0xC0A1E5CE as a signed 32-bit number).
const Encoding int32 = -0x3f5e1a32

// The bits of a message's flags: formats in the low 16, actions in the top 8.
const (
	formatText    uint32 = 1 << 0
	formatMask    uint32 = 0xffff
	actionCaps    uint32 = 1 << 24
	actionRequest uint32 = 1 << 25
	actionPeek    uint32 = 1 << 26
	actionNotify  uint32 = 1 << 27
	actionProvide uint32 = 1 << 28
	actionMask    uint32 = 0xff << 24
)

// MaxText is the most text shared either way, in UTF-8 bytes. Clipboard text rides the same
// data channel as the screen, so a bigger one would hold the picture back for seconds on a slow
// link; the extension's own default for unsolicited text is far above what typing ever needs.
const MaxText = 1 << 20

// Action is what a clipboard message from the viewer asks or tells.
type Action int

const (
	None    Action = iota // nothing to act on: an unknown, malformed or oversized message
	Caps                  // what the viewer takes
	Request               // send the PC's text
	Peek                  // say whether the PC has text
	Notify                // the viewer has new clipboard content
	Provide               // the viewer's text, for the PC's clipboard
)

// Message is one clipboard message from the viewer.
type Message struct {
	Action   Action
	Text     bool   // it is about text (Caps: the viewer takes text)
	Notifies bool   // Caps: the viewer takes Notify
	Content  string // Provide: the text, with CRLF line ends and no terminating NUL
}

// actionOf names a message's action: Caps whatever else is set with it (its other bits list the
// actions the sender takes), otherwise the one action bit set.
func actionOf(flags uint32) Action {
	if flags&actionCaps != 0 {
		return Caps
	}
	switch flags & actionMask {
	case actionRequest:
		return Request
	case actionPeek:
		return Peek
	case actionNotify:
		return Notify
	case actionProvide:
		return Provide
	}
	return None
}
