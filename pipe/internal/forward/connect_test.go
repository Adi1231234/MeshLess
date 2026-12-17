package forward

import (
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

// What the hub and the device answer is told apart from a direct path that was not found.
func TestApplyNamesWhatWentWrong(t *testing.T) {
	for _, c := range []struct {
		m    hub.Message
		want string
	}{
		{hub.Message{Type: "error", To: "device:pc-1", Error: "unreachable"}, "pc-1 is not connected to the hub"},
		{hub.Message{Type: "error", Error: "ssh is off"}, "device: ssh is off"},
		{hub.Message{Type: "answer"}, "device: an answer without a session description"},
	} {
		if err := apply(nil, c.m); err == nil || err.Error() != c.want {
			t.Errorf("%+v: got %v, want %q", c.m, err, c.want)
		}
	}
	if err := apply(nil, hub.Message{Type: "candidate"}); err != nil {
		t.Errorf("a candidate message without a candidate: got %v", err)
	}
}
