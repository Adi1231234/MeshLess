// Package files serves the PC's disks over SFTP (pkg/sftp), as the service's own account: the
// ssh channel's "sftp" subsystem and the site's "files" data channel (docs/protocol.md).
package files

import (
	"errors"
	"io"

	"github.com/pkg/sftp"
)

// Serve answers SFTP requests on rw until the other side ends the session, which is no error.
func Serve(rw io.ReadWriteCloser) error {
	server, err := sftp.NewServer(rw)
	if err != nil {
		return err
	}
	if err := server.Serve(); !errors.Is(err, io.EOF) {
		return err
	}
	return nil
}
