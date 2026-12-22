package files

import (
	"bytes"
	"fmt"
	"io"
	"net"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/pkg/sftp"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
)

type reported struct {
	name   string
	detail event.Detail
}

// session runs do as the client of a session on a new folder, and is what the session reported.
func session(t *testing.T, do func(c *sftp.Client, dir string) error) (dir string, got []reported) {
	t.Helper()
	dir = "/" + filepath.ToSlash(t.TempDir())
	pc, site := net.Pipe()
	done := make(chan error, 1)
	go func() {
		done <- Serve(pc, func(name string, d event.Detail) { got = append(got, reported{name, d}) })
	}()
	c, err := sftp.NewClientPipe(site, site)
	if err != nil {
		t.Fatal(err)
	}
	if err := do(c, dir); err != nil {
		t.Error(err)
	}
	site.Close()
	<-done
	return dir, got
}

func upload(c *sftp.Client, path string, size int) error {
	f, err := c.Create(path)
	if err != nil {
		return err
	}
	if _, err := f.ReadFrom(bytes.NewReader(make([]byte, size))); err != nil {
		return err
	}
	return f.Close()
}

func TestFilesMovedAreReported(t *testing.T) {
	const size = 300_000 // many packets
	dir, got := session(t, func(c *sftp.Client, dir string) error {
		part := dir + "/a.bin.0123abcd.meshless-part"
		if err := upload(c, part, size); err != nil {
			return err
		}
		if err := c.Rename(part, dir+"/a.bin"); err != nil {
			return err
		}
		if _, err := c.ReadDir(dir); err != nil {
			return err
		}
		if _, err := c.Open(dir + "/none"); err == nil {
			return fmt.Errorf("opened a file that is not there")
		}
		f, err := c.Open(dir + "/a.bin")
		if err != nil {
			return err
		}
		if n, err := io.Copy(io.Discard, f); err != nil || n != size {
			return fmt.Errorf("read %d: %v", n, err)
		}
		return f.Close()
	})
	want := []reported{
		{event.FileReceived, event.Detail{"path": dir + "/a.bin", "size": uint64(size)}},
		{event.FileSent, event.Detail{"path": dir + "/a.bin", "size": uint64(size)}},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("reported %v, want %v", got, want)
	}
}

func TestAFileCutShortIsReportedAsCut(t *testing.T) {
	dir, got := session(t, func(c *sftp.Client, dir string) error {
		f, err := c.Create(dir + "/a.bin")
		if err == nil {
			_, err = f.Write(make([]byte, 7))
		}
		return err
	})
	want := []reported{{event.FileReceived, event.Detail{"path": dir + "/a.bin", "size": uint64(7), "cut": true}}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("reported %v, want %v", got, want)
	}
}

func TestManyFilesAreSummed(t *testing.T) {
	_, got := session(t, func(c *sftp.Client, dir string) error {
		for i := range 53 {
			if err := upload(c, fmt.Sprintf("%s/%d", dir, i), 10); err != nil {
				return err
			}
		}
		return nil
	})
	want := reported{event.FilesMore, event.Detail{"files": 3, "size": uint64(30)}}
	if len(got) != 51 || !reflect.DeepEqual(got[50], want) {
		t.Fatalf("%d reports: %v; want 51, the last %v", len(got), got, want)
	}
}
