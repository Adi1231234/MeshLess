// Package files serves the PC's disks over SFTP (pkg/sftp), as the service's own account: the
// ssh channel's "sftp" subsystem and the site's "files" data channel (docs/protocol.md).
package files

import (
	"errors"
	"io"

	"github.com/pkg/sftp"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/files/transfers"
)

// Serve answers SFTP requests on rw until the other side ends the session, which is no error. Each
// file moved goes to report.
func Serve(rw io.ReadWriteCloser, report event.Report) error {
	watched := transfers.Watch(rw, report)
	defer watched.End()
	server, err := sftp.NewServer(watched)
	if err != nil {
		return err
	}
	if err := server.Serve(); !errors.Is(err, io.EOF) {
		return err
	}
	return nil
}
