package peer

import (
	"fmt"
	"strings"
	"sync"

	"github.com/pion/ice/v4"
)

// tally counts candidates by type: sent, failed to send, and received.
type tally struct {
	mu                     sync.Mutex
	sent, failed, received count
	lastError              string          // of the last send that failed
	seen                   map[string]bool // the received ones: most come twice, see receive
}

func (t *tally) send(candidate string, err error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if err != nil {
		t.failed[kind(candidate)]++
		t.lastError = cause(err)
		return
	}
	t.sent[kind(candidate)]++
}

// receive counts a candidate once, though it may come in the description, there once for each
// component, and again in a message of its own.
func (t *tally) receive(candidate string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	c, err := ice.UnmarshalCandidate(candidate)
	if err != nil { // an empty one marks the end
		return
	}
	id := fmt.Sprint(c.Type(), c.NetworkType(), c.Address(), c.Port())
	if t.seen[id] {
		return
	}
	if t.seen == nil {
		t.seen = map[string]bool{}
	}
	t.seen[id] = true
	t.received[c.Type()]++
}

func (t *tally) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	failed := ""
	if t.lastError != "" {
		failed = fmt.Sprintf("failed to send %s, last error: %s, ", t.failed, t.lastError)
	}
	return fmt.Sprintf("candidates sent %s, %sreceived %s", t.sent, failed, t.received)
}

// count is a number of candidates of each ice.CandidateType.
type count [ice.CandidateTypeRelay + 1]int

func kind(candidate string) ice.CandidateType {
	c, err := ice.UnmarshalCandidate(candidate)
	if err != nil {
		return ice.CandidateTypeUnspecified
	}
	return c.Type()
}

// String is the total and what it is made of, e.g. "3 (2 host, 1 relay)", or "0".
func (n count) String() string {
	total, parts := 0, []string{}
	for kind, some := range n {
		if some > 0 {
			total += some
			parts = append(parts, fmt.Sprintf("%d %s", some, ice.CandidateType(kind)))
		}
	}
	if total == 0 {
		return "0"
	}
	return fmt.Sprintf("%d (%s)", total, strings.Join(parts, ", "))
}

// cause is the last part of a network error's text ("write tcp <address>: i/o timeout"): the
// parts before it name addresses. The WebSocket library keeps some such errors as text only.
func cause(err error) string {
	text := err.Error()
	return strings.TrimSpace(text[strings.LastIndex(text, ": ")+1:])
}
