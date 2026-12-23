package netchange

import (
	"os"
	"os/exec"
	"testing"
	"time"
)

func watch(t *testing.T) (<-chan struct{}, func()) {
	t.Helper()
	changed, stop, err := Watch()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(stop)
	return changed, stop
}

func TestABurstIsOneValueAndEveryWatcherHears(t *testing.T) {
	a, _ := watch(t)
	b, _ := watch(t)
	for range 50 {
		notified(0, 0, 0)
	}
	for _, changed := range []<-chan struct{}{a, b} {
		if len(changed) != 1 {
			t.Fatalf("%d values wait, want 1", len(changed))
		}
	}
}

func TestAStoppedWatcherHearsNothing(t *testing.T) {
	changed, stop := watch(t)
	stop()
	stop() // again is harmless
	for len(changed) > 0 {
		<-changed // a real change while the test ran
	}
	notified(0, 0, 0)
	if len(changed) != 0 || len(watching) != 0 {
		t.Fatalf("%d values, %d watchers left", len(changed), len(watching))
	}
}

// Go allows about 2,000 callbacks in a process and never frees one.
func TestWatchingAgainAndAgainUsesOneCallback(t *testing.T) {
	for range 2500 {
		_, stop, err := Watch()
		if err != nil {
			t.Fatal(err)
		}
		stop()
	}
}

// An address added to the loopback interface is a real change that Windows tells of. It is made
// only on CI's own machine, which is thrown away after.
func TestWindowsTellsOfARealChange(t *testing.T) {
	if os.Getenv("GITHUB_ACTIONS") == "" {
		t.Skip("changes the network settings: only on CI")
	}
	changed, _ := watch(t)
	netsh := func(do string, more ...string) {
		args := append([]string{"interface", "ipv4", do, "address", "Loopback Pseudo-Interface 1", "192.0.2.77"}, more...)
		if out, err := exec.Command("netsh", args...).CombinedOutput(); err != nil {
			t.Fatalf("netsh %v: %v: %s", args, err, out)
		}
	}
	netsh("add", "255.255.255.255")
	defer netsh("delete")
	select {
	case <-changed:
	case <-time.After(10 * time.Second):
		t.Fatal("Windows told of nothing")
	}
}
