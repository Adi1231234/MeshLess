//go:build !windows

package screen

import "errors"

// RunHelper is Windows only.
func RunHelper() error {
	return errors.New("the screen helper runs on Windows only")
}
