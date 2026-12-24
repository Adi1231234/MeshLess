package control

import (
	"context"
	"encoding/json"

	"github.com/Adi1231234/MeshLess/pipe/internal/session"
)

// popup shows the message box; a test puts its own in.
var popup = session.Message

const (
	maxText    = 4000
	maxTitle   = 100
	maxSeconds = 24 * 60 * 60
)

type messageParams struct {
	Title   string `json:"title"`
	Text    string `json:"text"`
	Seconds uint32 `json:"seconds"`
	Wait    bool   `json:"wait"`
}

type messageResult struct {
	Answer string `json:"answer"` // "closed" or "sent"
}

func message(_ context.Context, params json.RawMessage) (any, error) {
	p := messageParams{Title: "MeshLess"}
	if err := decode(params, &p); err != nil {
		return nil, err
	}
	switch {
	case p.Text == "" || len([]rune(p.Text)) > maxText:
		return nil, invalid("text is 1 to 4000 characters")
	case p.Title == "" || len([]rune(p.Title)) > maxTitle:
		return nil, invalid("title is 1 to 100 characters")
	case p.Seconds > maxSeconds:
		return nil, invalid("seconds is at most a day")
	}
	answer, err := popup(p.Title, p.Text, p.Seconds, p.Wait)
	if err != nil {
		return nil, err
	}
	return messageResult{Answer: answer}, nil
}
