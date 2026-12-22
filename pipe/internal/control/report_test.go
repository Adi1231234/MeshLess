package control

import (
	"errors"
	"reflect"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
)

func TestOnlyAPowerActionDoneIsReported(t *testing.T) {
	for _, c := range []struct {
		name    string
		fail    error
		confirm bool
		want    []event.Detail
	}{
		{"done", nil, true, []event.Detail{{"action": "restart"}}},
		{"not confirmed", nil, false, nil},
		{"failed", errors.New("access is denied"), true, nil},
	} {
		t.Run(c.name, func(t *testing.T) {
			fake(t, c.fail)
			var got []event.Detail // written before the call is answered
			conn := dialReporting(t, func(name string, d event.Detail) {
				if name != event.Power {
					t.Errorf("reported %s", name)
				}
				got = append(got, d)
			})
			call(t, conn, "power", powerParams{Action: "restart", Confirm: c.confirm}, nil)
			if !reflect.DeepEqual(got, c.want) {
				t.Fatalf("reported %v, want %v", got, c.want)
			}
		})
	}
}
