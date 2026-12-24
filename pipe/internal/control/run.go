package control

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/sourcegraph/jsonrpc2"

	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
)

type runParams struct {
	ID  string `json:"id"`
	Now bool   `json:"now"`
}

// waitRun answers when the run is over, or with now how it stands at once.
func waitRun(followed *runs.Registry) method {
	return onRun(func(ctx context.Context, p runParams) (runs.State, error) {
		return followed.Wait(ctx, p.ID, p.Now)
	})
}

// stopRun ends every program in the run and answers once they are gone.
func stopRun(followed *runs.Registry) method {
	return onRun(func(ctx context.Context, p runParams) (runs.State, error) {
		return followed.Stop(ctx, p.ID)
	})
}

func onRun(do func(context.Context, runParams) (runs.State, error)) method {
	return func(ctx context.Context, params json.RawMessage) (any, error) {
		var p runParams
		if err := decode(params, &p); err != nil {
			return nil, err
		}
		state, err := do(ctx, p)
		switch {
		case errors.Is(err, runs.ErrUnknown):
			return nil, &jsonrpc2.Error{Code: codeUnknown, Message: err.Error()}
		case errors.Is(err, runs.ErrID):
			return nil, invalid(err.Error())
		case err != nil:
			return nil, err
		}
		return state, nil
	}
}
