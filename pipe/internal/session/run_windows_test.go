package session

import (
	"context"
	"os/exec"
	"strings"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
)

// What a command of the person at the screen started is followed and ended like SYSTEM's own,
// and its output reaches a file that SYSTEM made.
func TestSystemFollowsACommandOfThePersonAtTheScreen(t *testing.T) {
	needSystem(t)
	followed, err := runs.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("cmd", "/c", `whoami & start "" /b ping -n 600 127.0.0.1 >nul`)
	release, err := AsUser(cmd)
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	if _, err := followed.Detach(cmd, "r1"); err != nil {
		t.Fatal(err)
	}
	if err := cmd.Wait(); err != nil {
		t.Error(err)
	}
	ctx := context.Background()
	if s, err := followed.Wait(ctx, "r1", true); err != nil || s.Over || len(s.Programs) == 0 {
		t.Errorf("after the command ended: %+v, %v", s, err)
	}
	name, err := SignedIn()
	if err != nil {
		t.Error(err)
	}
	if s, err := followed.Stop(ctx, "r1"); err != nil || !s.Over || !strings.EqualFold(strings.TrimSpace(s.Tail), name) {
		t.Errorf("%s stopped: %+v, %v", name, s, err)
	}
}
