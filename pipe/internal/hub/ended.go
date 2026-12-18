package hub

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/gorilla/websocket"
)

// The close codes the hub ends a device's socket with (worker/src/hub.ts).
const (
	closeReplaced = 4000 // another connection with the same device id took this one's place
	closeRemoved  = 4001 // the device was removed from the hub
)

var (
	// ErrReplaced: another connection with this device id replaced this one.
	ErrReplaced = errors.New("the hub took a newer connection with this device id in its place")
	// ErrRemoved: the hub no longer admits this device: it was removed, or its key is not the
	// one the hub has.
	ErrRemoved = errors.New("the hub no longer admits this device (removed, or another key)")
	// ErrTooMany: too many PCs are asking to join; this one asks again later.
	ErrTooMany = errors.New("too many PCs are asking to join the hub")
)

// refused names why the hub refused to open path.
func refused(path string, resp *http.Response) error {
	switch resp.StatusCode {
	case http.StatusUnauthorized:
		return fmt.Errorf("hub refused %s: %w", path, ErrRemoved)
	case http.StatusTooManyRequests:
		return fmt.Errorf("hub refused %s: %w", path, ErrTooMany)
	}
	return fmt.Errorf("hub refused %s: %s", path, resp.Status)
}

// ended names why a socket that was open ended, from the error its read ended with.
func ended(err error) error {
	switch {
	case websocket.IsCloseError(err, closeReplaced):
		return ErrReplaced
	case websocket.IsCloseError(err, closeRemoved):
		return ErrRemoved
	}
	return err
}
