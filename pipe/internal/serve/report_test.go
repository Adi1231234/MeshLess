package serve

import (
	"context"
	"encoding/json"
	"log"
	"strings"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/hub/hubtest"
)

// TestEventsWaitForTheHub reports events while there is no hub, and again after its socket ended.
func TestEventsWaitForTheHub(t *testing.T) {
	h := hubtest.New(t)
	cfg := newConfig(t, h, map[string]any{"id": "pc-1"})
	h.Put("pc-1", publicKey(t, cfg))
	ctx := t.Context()
	d := &device{cfg: cfg, reports: reports{wake: make(chan struct{}, 1)}}
	go d.sendReports(ctx)
	report := d.reporter("s1")
	for _, names := range [][]string{{"one", "two"}, {"three", "four"}} {
		for _, name := range names {
			report(name, event.Detail{"size": 1})
		}
		connected, leave := context.WithCancel(ctx)
		ended := make(chan struct{})
		go func() { _, _ = d.connect(connected); close(ended) }()
		for _, name := range names {
			if m := wait(t, h.Events); m.Event != name || m.Session != "s1" || m.To != "hub" {
				t.Fatalf("the hub heard %+v, want %s", m, name)
			}
		}
		leave()
		<-ended
	}
}

func TestEventAsTheProtocolHasIt(t *testing.T) {
	d := &device{reports: reports{wake: make(chan struct{}, 1)}}
	d.reporter("s1")(event.Power, event.Detail{"action": "sleep"})
	d.reporter("s1")(event.ShellOpened, nil)
	for i, want := range []string{
		`{"to":"hub","type":"event","session":"s1","event":"power","detail":{"action":"sleep"}}`,
		`{"to":"hub","type":"event","session":"s1","event":"shell-opened"}`,
	} {
		if got, err := json.Marshal(d.reports.waiting[i]); err != nil || string(got) != want {
			t.Errorf("%s (%v), want %s", got, err, want)
		}
	}
}

// logLines passes on each line logged.
type logLines chan string

func (l logLines) Write(line []byte) (int, error) {
	l <- string(line)
	return len(line), nil
}

// TestEventsDroppedAreTold fills the queue past its limit while there is no hub: the events that
// waited are sent, and then the log tells how many were not.
func TestEventsDroppedAreTold(t *testing.T) {
	logged := make(logLines, 100)
	old := log.Writer()
	log.SetOutput(logged)
	t.Cleanup(func() { log.SetOutput(old) })
	h := hubtest.New(t)
	cfg := newConfig(t, h, map[string]any{"id": "pc-1"})
	h.Put("pc-1", publicKey(t, cfg))
	d := &device{cfg: cfg, reports: reports{wake: make(chan struct{}, 1)}}
	for range reportsMax + 5 {
		d.reporter("s1")("one", nil)
	}
	if len(d.reports.waiting) != reportsMax {
		t.Fatalf("%d wait", len(d.reports.waiting))
	}
	go d.sendReports(t.Context())
	ended := make(chan struct{})
	connected, leave := context.WithCancel(t.Context())
	go func() { _, _ = d.connect(connected); close(ended) }()
	for range reportsMax {
		wait(t, h.Events)
	}
	for !strings.Contains(wait(t, logged), "serve: 5 events are missing") {
	}
	leave()
	<-ended
	if n := d.reports.takeDropped(); n != 0 {
		t.Fatalf("%d would be told again", n)
	}
}
