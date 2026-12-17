package screen

import (
	"bufio"
	"encoding/binary"
	"image"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen/layout"
)

// ExtendedDesktopSize and SetDesktopSize (the RFB community spec): the viewer is told the
// monitors it sees and where they sit on its picture, and asks for another view with
// SetDesktopSize (see layout.Choose and docs/protocol.md).
const (
	encodingExtendedDesktopSize = -308
	clientSetDesktopSize        = 251
)

// The ExtendedDesktopSize rectangle's x (who changed the layout) and y (what came of a request).
const (
	byServer      = 0
	byViewer      = 1
	layoutOK      = 0
	layoutInvalid = 3
)

// wireScreen is one SCREEN of both messages.
type wireScreen struct {
	ID         uint32
	X, Y, W, H uint16
	Flags      uint32 // none are defined; sent as 0 and ignored
}

// readSetDesktopSize reads SetDesktopSize after its type.
func readSetDesktopSize(r *bufio.Reader) (message, error) {
	var head struct {
		_      uint8
		W, H   uint16
		Number uint8
		_      uint8
	}
	if err := binary.Read(r, binary.BigEndian, &head); err != nil {
		return message{}, err
	}
	screens := make([]wireScreen, head.Number)
	if err := binary.Read(r, binary.BigEndian, screens); err != nil {
		return message{}, err
	}
	m := message{kind: msgSetDesktopSize, size: image.Pt(int(head.W), int(head.H))}
	for _, s := range screens {
		at := image.Pt(int(s.X), int(s.Y))
		m.screens = append(m.screens, layout.Monitor{ID: s.ID,
			Rect: image.Rectangle{Min: at, Max: at.Add(image.Pt(int(s.W), int(s.H)))}})
	}
	return m, nil
}

// writeDesktopLayout sends a FramebufferUpdate of one ExtendedDesktopSize rectangle: a picture
// of size made of screens. The spec lets no picture change share its update.
func writeDesktopLayout(w *bufio.Writer, reason, status int, size image.Point,
	screens []layout.Monitor) error {
	_ = binary.Write(w, binary.BigEndian, []uint16{0, 1}) // type 0, padding, one rectangle
	_ = binary.Write(w, binary.BigEndian, []uint16{
		uint16(reason), uint16(status), uint16(size.X), uint16(size.Y)})
	_ = binary.Write(w, binary.BigEndian, []int32{encodingExtendedDesktopSize})
	_ = binary.Write(w, binary.BigEndian, []uint8{uint8(len(screens)), 0, 0, 0})
	for _, s := range screens {
		r := s.Rect
		_ = binary.Write(w, binary.BigEndian, wireScreen{ID: s.ID, X: uint16(r.Min.X),
			Y: uint16(r.Min.Y), W: uint16(r.Dx()), H: uint16(r.Dy())})
	}
	return w.Flush()
}
