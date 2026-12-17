package screen

import (
	"bufio"
	"io"
)

// Continuous updates (RFB's EnableContinuousUpdates): the viewer asks once, and the server then
// sends each change as it happens instead of waiting for a request per update. noVNC asks for
// them with a pseudo-encoding and turns them on when the server answers EndOfContinuousUpdates.
const (
	encodingContinuousUpdates = -313
	encodingCopyRect          = 1
	clientEnableContinuous    = 150 // and the server's EndOfContinuousUpdates
)

// readEnableContinuous reads EnableContinuousUpdates after its type: the flag, then the area,
// which is not used: noVNC always gives its whole screen.
func readEnableContinuous(r *bufio.Reader) (message, error) {
	var b [9]byte
	if _, err := io.ReadFull(r, b[:]); err != nil {
		return message{}, err
	}
	return message{kind: msgContinuous, enable: b[0] != 0}, nil
}

func writeEndOfContinuous(w *bufio.Writer) error {
	_ = w.WriteByte(clientEnableContinuous)
	return w.Flush()
}
