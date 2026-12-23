package serve

import (
	"context"
	"log"
	"os"
	"strings"
	"testing"
	"time"
)

// The line in the log tells that a wait was cut short, so a change of the network from while the
// connection was open must not write it.
func TestAnEventWhileConnectedIsNotLoggedAfterTheDrop(t *testing.T) {
	var lines strings.Builder
	log.SetOutput(&lines)
	defer log.SetOutput(os.Stderr)
	for range 20 { // the change and the end of a pause of 0 are ready together, and Go picks either
		tries(t, 2000, []float64{20}, func(ctx context.Context, n int) (bool, error) {
			select {
			case <-ctx.Done():
			case <-time.After(1000 * time.Second):
			}
			return true, errBroke
		})
	}
	if strings.Contains(lines.String(), "network changed") {
		t.Fatalf("the log blames a change that was over long before the drop:\n%s", lines.String())
	}
}
