//go:build !windows

package leave

import "errors"

// Start: MeshLess installs as a service on Windows only.
func Start() error { return errors.New("uninstalling is supported on Windows only") }
