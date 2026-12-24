package sshd

import (
	"os"

	"golang.org/x/sys/windows"
)

// held is a stream that gives input and then ends. Windows keeps all of it meanwhile, so whoever
// reads it needs nothing more from this program.
func held(input []byte) (*os.File, error) {
	var from, to windows.Handle
	if err := windows.CreatePipe(&from, &to, nil, uint32(len(input))); err != nil {
		return nil, err
	}
	out, in := os.NewFile(uintptr(from), "input"), os.NewFile(uintptr(to), "input")
	_, err := in.Write(input)
	if closed := in.Close(); err == nil {
		err = closed
	}
	if err != nil {
		_ = out.Close()
		return nil, err
	}
	return out, nil
}
