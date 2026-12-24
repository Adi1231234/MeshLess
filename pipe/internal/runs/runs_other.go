//go:build !windows

package runs

import (
	"context"
	"errors"
	"os/exec"
)

var errWindows = errors.New("runs are followed on Windows only")

// Registry follows nothing here: the pipe serves its PCs on Windows.
type Registry struct{}

// Run is never made here.
type Run struct{}

// Open always fails.
func Open(string) (*Registry, error) { return nil, errWindows }

// Start always fails.
func (*Registry) Start(*exec.Cmd, string) (*Run, error) { return nil, errWindows }

// Detach always fails.
func (*Registry) Detach(*exec.Cmd, string) (string, error) { return "", errWindows }

// Wait always fails.
func (*Registry) Wait(context.Context, string, bool) (State, error) { return State{}, errWindows }

// Stop always fails.
func (*Registry) Stop(context.Context, string) (State, error) { return State{}, errWindows }

// Kill does nothing.
func (*Run) Kill() {}

// Release does nothing.
func (*Run) Release() {}
