//go:build !windows

package svc

import "errors"

// Configure applies the registration to a service already there: on Windows only, where an update
// replaces the program and keeps the service (configure_windows.go).
func Configure(string) error {
	return errors.New("service configure is for Windows only")
}
