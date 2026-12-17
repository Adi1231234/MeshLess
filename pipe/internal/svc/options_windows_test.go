package svc

import (
	"testing"
	"time"

	"github.com/kardianos/service"
	"golang.org/x/sys/windows/svc/mgr"
)

// Every option the service is created with is one an update applies, as Windows takes it.
func TestRegistrationIsAppliedOnUpdate(t *testing.T) {
	w, err := windowsOptions(registration(`C:\ProgramData\MeshLess\pipe.json`).Option)
	if err != nil {
		t.Fatal(err)
	}
	want := mgr.RecoveryAction{Type: mgr.ServiceRestart, Delay: 5 * time.Second}
	if w.startType != mgr.StartAutomatic || w.delayed || w.resetPeriod != 60 ||
		len(w.recovery) != 1 || w.recovery[0] != want {
		t.Fatalf("settings %+v", w)
	}
}

func TestUnknownOptionIsRefused(t *testing.T) {
	for _, o := range []service.KeyValue{{"Interactive": true}, {"StartType": "sometimes"}, {"OnFailureResetPeriod": "60"}} {
		if _, err := windowsOptions(o); err == nil {
			t.Errorf("%v was taken", o)
		}
	}
}

func TestNoFailureOptionMeansNoRecovery(t *testing.T) {
	w, err := windowsOptions(service.KeyValue{})
	if err != nil || w.recovery != nil || w.startType != mgr.StartAutomatic {
		t.Fatalf("settings %+v, %v", w, err)
	}
}

// The command line is the one the service was created with, quoted where it has spaces.
func TestCommandLine(t *testing.T) {
	got := commandLine(`C:\Program Files\MeshLess\MeshLess-pipe.exe`, registration(`C:\ProgramData\MeshLess\pipe.json`).Arguments)
	want := `"C:\Program Files\MeshLess\MeshLess-pipe.exe" service run --config C:\ProgramData\MeshLess\pipe.json`
	if got != want {
		t.Fatalf("got %s", got)
	}
}
