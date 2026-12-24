package main

import (
	"log"
	"os"
	"os/exec"
	"strings"
	"testing"
)

// The MCP shows its caller the last line of a forward's stderr, so that line must be the reason.
// A connection given up logs its end on a goroutine of its own, and in about one run of eight
// against a hub that knew no such device that line came last. Here one logs all the time.
func TestTheReasonIsTheLastLine(t *testing.T) {
	const failing = "MESHLESS_TEST_FAILING"
	if os.Getenv(failing) != "" {
		go func() {
			for {
				log.Print("pc-1: closed")
			}
		}()
		for range 100 { // the other one is running by then
			log.Print("pc-1: connecting")
		}
		fail("the reason")
	}
	for range 10 {
		cmd := exec.Command(os.Args[0], "-test.run", "^"+t.Name()+"$")
		cmd.Env = append(os.Environ(), failing+"=1")
		out, _ := cmd.CombinedOutput()
		lines := strings.Split(strings.TrimSpace(string(out)), "\n")
		if last := lines[len(lines)-1]; last != "the reason" {
			t.Fatalf("the last line is %q", last)
		}
	}
}
