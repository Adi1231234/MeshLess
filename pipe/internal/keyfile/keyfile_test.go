package keyfile

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTheKeyIsMadeOnceAndKept(t *testing.T) {
	path := filepath.Join(t.TempDir(), "device_ed25519_key")
	made, err := LoadOrCreate(path, "test")
	if err != nil {
		t.Fatal(err)
	}
	kept, err := LoadOrCreate(path, "test")
	if err != nil {
		t.Fatal(err)
	}
	if !made.Equal(kept) {
		t.Fatal("the second load made another key")
	}
	if entries, _ := os.ReadDir(filepath.Dir(path)); len(entries) != 1 {
		t.Fatalf("the folder holds %d files, want the key alone", len(entries))
	}
}

// A file that is no key is an error, not a reason to make another: a device signs in with the
// key the hub has, so a new one would never be let in.
func TestAFileThatIsNoKeyIsAnError(t *testing.T) {
	path := filepath.Join(t.TempDir(), "device_ed25519_key")
	if err := os.WriteFile(path, []byte("-----BEGIN OPENSSH"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadOrCreate(path, "test"); err == nil {
		t.Fatal("a broken key file was taken")
	}
	if data, _ := os.ReadFile(path); string(data) != "-----BEGIN OPENSSH" {
		t.Fatal("the broken file was overwritten")
	}
}

func TestAMissingFolderIsAnError(t *testing.T) {
	if _, err := LoadOrCreate(filepath.Join(t.TempDir(), "gone", "key"), "test"); err == nil {
		t.Fatal("a key was written into a folder that does not exist")
	}
}
