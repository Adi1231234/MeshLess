package sshd

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/pkg/sftp"
)

// The MCP uploads a file under a name of its own, then renames it over the target with
// posix-rename@openssh.com, so a cut upload leaves the old file whole. This server must offer that
// extension, and the rename must replace a file that exists (Go's os.Rename: MoveFileEx with
// MOVEFILE_REPLACE_EXISTING on Windows). Plain SFTP rename refuses an existing target.
func TestPosixRenameReplacesAnExistingFile(t *testing.T) {
	files, err := sftp.NewClient(connect(t))
	if err != nil {
		t.Fatal(err)
	}
	defer files.Close()
	if _, ok := files.HasExtension("posix-rename@openssh.com"); !ok {
		t.Fatal("the server does not offer posix-rename@openssh.com")
	}
	dir := t.TempDir()
	target, part := filepath.Join(dir, "f.txt"), filepath.Join(dir, "f.txt.part")
	for path, text := range map[string]string{target: "old", part: "new"} {
		if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	remote := func(path string) string { return "/" + filepath.ToSlash(path) }
	if files.Rename(remote(part), remote(target)) == nil {
		t.Fatal("plain rename replaced an existing file")
	}
	if err := files.PosixRename(remote(part), remote(target)); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(target); string(got) != "new" {
		t.Fatalf("target holds %q", got)
	}
	if _, err := os.Stat(part); !os.IsNotExist(err) {
		t.Fatalf("the part is still there: %v", err)
	}
}
