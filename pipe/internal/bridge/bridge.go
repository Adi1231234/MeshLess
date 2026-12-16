// Package bridge joins one stream (a TCP connection, a helper's stdio) to one detached data
// channel, both ways, holding the sender back while the channel has more than a megabyte
// waiting to go out.
package bridge

import (
	"io"

	"github.com/pion/webrtc/v4"
)

const (
	chunk = 16 * 1024  // what browsers accept in one message, too
	high  = 1 << 20    // stop reading TCP above this much unsent
	low   = 256 * 1024 // and go on once it drains below this
	inbox = 64 * 1024  // a detached read needs room for a whole message
)

// Run copies until either side ends, then closes both.
func Run(dc *webrtc.DataChannel, raw io.ReadWriteCloser, conn io.ReadWriteCloser) {
	drained := make(chan struct{}, 1)
	closed := make(chan struct{})
	dc.SetBufferedAmountLowThreshold(low)
	dc.OnBufferedAmountLow(func() {
		select {
		case drained <- struct{}{}:
		default:
		}
	})
	dc.OnClose(func() { close(closed) })

	done := make(chan struct{}, 2)
	go func() { toChannel(dc, raw, conn, drained, closed); done <- struct{}{} }()
	go func() { copyBuffer(conn, raw, inbox); done <- struct{}{} }()
	<-done
	_ = conn.Close()
	_ = raw.Close()
}

func toChannel(dc *webrtc.DataChannel, raw io.Writer, conn io.Reader, drained, closed <-chan struct{}) {
	buf := make([]byte, chunk)
	for {
		n, err := conn.Read(buf)
		if n > 0 {
			for dc.BufferedAmount() > high {
				select {
				case <-drained:
				case <-closed:
					return
				}
			}
			if _, werr := raw.Write(buf[:n]); werr != nil {
				return
			}
		}
		if err != nil {
			return
		}
	}
}

// copyBuffer is io.Copy with a buffer that really is used: io.CopyBuffer would hand the read to
// the stream's ReadFrom, whose smaller buffer cannot take a whole data channel message.
func copyBuffer(dst io.Writer, src io.Reader, size int) {
	buf := make([]byte, size)
	for {
		n, err := src.Read(buf)
		if n > 0 {
			if _, werr := dst.Write(buf[:n]); werr != nil {
				return
			}
		}
		if err != nil {
			return
		}
	}
}
