package control

import (
	"context"
	"encoding/json"

	"github.com/Adi1231234/MeshLess/pipe/internal/session"
	"github.com/sourcegraph/jsonrpc2"
)

// seconds is how long Windows waits, showing why, before it restarts or shuts down.
const seconds = 5

// actions do what a confirmed power request asks; a test puts its own in.
var actions = map[string]func() error{
	"restart":  func() error { return shutDown(true) },
	"shutdown": func() error { return shutDown(false) },
	"sleep":    sleep,
}

// signedIn names who would lose their work; a test puts its own in.
var signedIn = session.SignedIn

type powerParams struct {
	Action  string `json:"action"`
	Confirm bool   `json:"confirm"`
}

// What would happen: an unconfirmed request's error data, and a confirmed one's result.
type powerPlan struct {
	Action  string `json:"action"`
	User    string `json:"user"` // DOMAIN\name, "" when no one is signed in
	Seconds int    `json:"seconds"`
}

func power(_ context.Context, params json.RawMessage) (any, error) {
	var p powerParams
	if err := decode(params, &p); err != nil {
		return nil, err
	}
	act, ok := actions[p.Action]
	if !ok {
		return nil, invalid(`action is "restart", "shutdown" or "sleep"`)
	}
	user, _ := signedIn() // an unknown user is no reason to refuse
	plan := powerPlan{Action: p.Action, User: user, Seconds: seconds}
	if p.Action == "sleep" {
		plan.Seconds = 1
	}
	if !p.Confirm { // the error's data says what would be done, so the site can ask first
		e := &jsonrpc2.Error{Code: codeConfirm, Message: "not done: send it again with confirm true"}
		e.SetError(plan)
		return nil, e
	}
	if err := act(); err != nil {
		return nil, err
	}
	return plan, nil
}
