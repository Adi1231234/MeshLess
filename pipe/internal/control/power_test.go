package control

import (
	"encoding/json"
	"errors"
	"testing"
)

// fake puts in a signed-in user and an action that only counts, for the test's length.
func fake(t *testing.T, fail error) *int {
	t.Helper()
	done := 0
	old, oldUser := actions, signedIn
	actions = map[string]func() error{"restart": func() error { done++; return fail }}
	signedIn = func() (string, error) { return `PC\someone`, nil }
	t.Cleanup(func() { actions, signedIn = old, oldUser })
	return &done
}

func TestPowerAsksFirst(t *testing.T) {
	done := fake(t, nil)
	code, err := call(t, dial(t), "power", powerParams{Action: "restart"}, nil)
	if code != codeConfirm || *done != 0 {
		t.Fatalf("code %d, done %d: want %d and nothing done", code, *done, codeConfirm)
	}
	var plan powerPlan
	if err.Data == nil || json.Unmarshal(*err.Data, &plan) != nil {
		t.Fatalf("no plan in %+v", err)
	}
	if plan != (powerPlan{Action: "restart", User: `PC\someone`, Seconds: seconds}) {
		t.Fatalf("plan %+v", plan)
	}
}

func TestPowerConfirmed(t *testing.T) {
	done := fake(t, nil)
	var plan powerPlan
	if code, err := call(t, dial(t), "power", powerParams{Action: "restart", Confirm: true}, &plan); code != -1 {
		t.Fatal(err)
	}
	if *done != 1 || plan.Action != "restart" {
		t.Fatalf("done %d, plan %+v", *done, plan)
	}
}

func TestPowerFailed(t *testing.T) {
	fake(t, errors.New("access is denied"))
	code, err := call(t, dial(t), "power", powerParams{Action: "restart", Confirm: true}, nil)
	if code != codeFailed || err.Message != "access is denied" {
		t.Fatalf("code %d, error %v", code, err)
	}
}

func TestPowerUnknownAction(t *testing.T) {
	done := fake(t, nil)
	code, _ := call(t, dial(t), "power", powerParams{Action: "hibernate", Confirm: true}, nil)
	if code != -32602 || *done != 0 {
		t.Fatalf("code %d, done %d", code, *done)
	}
}
