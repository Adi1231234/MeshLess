package runs

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

// What a command wrote stays: the handle it gets can only add to its log.
func TestACommandCannotRewriteItsLog(t *testing.T) {
	r := open(t, t.TempDir())
	if _, err := r.Detach(as("rewrite"), "r1"); err != nil {
		t.Fatal(err)
	}
	s, err := r.Wait(context.Background(), "r1", false)
	if err != nil || s.Exit == nil || *s.Exit != 0 || s.Tail != "written first, then this" {
		t.Fatalf("%+v, %v", s, err)
	}
}

// An uninstall deletes the folder, also while a run goes on.
func TestTheFolderCanBeDeletedWhileARunGoesOn(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "runs")
	r := open(t, dir)
	if _, err := r.Detach(as("last"), "r1"); err != nil {
		t.Fatal(err)
	}
	settled(t, r, "r1")
	if err := os.RemoveAll(dir); err != nil {
		t.Fatal(err)
	}
	if s := ask(t, r, "r1"); s.Over || s.Log != "" {
		t.Fatalf("%+v", s)
	}
}
