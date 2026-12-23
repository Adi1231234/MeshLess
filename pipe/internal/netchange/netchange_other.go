//go:build !windows

// Package netchange tells when this PC's network changes, on Windows only: the pipe serves its
// PCs on Windows.
package netchange

import "errors"

// Watch says that nothing tells of changes here.
func Watch() (changed <-chan struct{}, stop func(), err error) {
	return nil, func() {}, errors.ErrUnsupported
}
