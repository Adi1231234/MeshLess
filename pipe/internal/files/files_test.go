package files

import (
	"io"
	"net"
	"path/filepath"
	"testing"

	"github.com/pkg/sftp"
)

// TestBrowse does what the site's file browser does: make a folder, upload, list, rename,
// download and delete.
func TestBrowse(t *testing.T) {
	pc, site := net.Pipe()
	done := make(chan error, 1)
	go func() { done <- Serve(pc) }()
	c, err := sftp.NewClientPipe(site, site)
	if err != nil {
		t.Fatal(err)
	}
	dir := filepath.ToSlash(t.TempDir())
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(c.Mkdir(dir + "/folder"))
	f, err := c.Create(dir + "/folder/a.txt")
	must(err)
	_, err = f.Write([]byte("hello"))
	must(err)
	must(f.Close())
	must(c.Rename(dir+"/folder/a.txt", dir+"/folder/b.txt"))
	list, err := c.ReadDir(dir + "/folder")
	must(err)
	if len(list) != 1 || list[0].Name() != "b.txt" || list[0].Size() != 5 {
		t.Fatalf("listed %v", list)
	}
	f, err = c.Open(dir + "/folder/b.txt")
	must(err)
	body, err := io.ReadAll(f)
	must(err)
	must(f.Close())
	if string(body) != "hello" {
		t.Fatalf("downloaded %q", body)
	}
	must(c.Remove(dir + "/folder/b.txt"))
	must(c.RemoveDirectory(dir + "/folder"))
	must(c.Close())
	if err := <-done; err != nil {
		t.Fatalf("ended with %v", err)
	}
}
