package control

import (
	"context"
	"errors"
	"net"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
	"github.com/Adi1231234/MeshLess/pipe/internal/runs"
	"github.com/sourcegraph/jsonrpc2"
)

// dial serves a control channel over a pipe and returns the site's end of it.
func dial(t *testing.T) *jsonrpc2.Conn {
	t.Helper()
	return dialReporting(t, func(string, event.Detail) {})
}

func dialReporting(t *testing.T, report event.Report) *jsonrpc2.Conn {
	t.Helper()
	return dialWith(t, report, nil)
}

func dialWith(t *testing.T, report event.Report, followed *runs.Registry) *jsonrpc2.Conn {
	t.Helper()
	pc, site := net.Pipe()
	go Serve(pc, report, followed)
	stream := jsonrpc2.NewBufferedStream(site, jsonrpc2.PlainObjectCodec{})
	c := jsonrpc2.NewConn(context.Background(), stream, jsonrpc2.HandlerWithError(nil))
	t.Cleanup(func() { c.Close() })
	return c
}

// call asks for method and returns the JSON-RPC error's code, or -1 when it answered.
func call(t *testing.T, c *jsonrpc2.Conn, method string, params, result any) (int64, *jsonrpc2.Error) {
	t.Helper()
	err := c.Call(context.Background(), method, params, result)
	if err == nil {
		return -1, nil
	}
	var rpc *jsonrpc2.Error
	if !errors.As(err, &rpc) {
		t.Fatalf("%s: %v", method, err)
	}
	return rpc.Code, rpc
}

func TestUnknownMethod(t *testing.T) {
	if code, _ := call(t, dial(t), "format", nil, nil); code != jsonrpc2.CodeMethodNotFound {
		t.Fatalf("code %d, want %d", code, jsonrpc2.CodeMethodNotFound)
	}
}

func TestBadParams(t *testing.T) {
	if code, _ := call(t, dial(t), "power", []int{1}, nil); code != jsonrpc2.CodeInvalidParams {
		t.Fatalf("code %d, want %d", code, jsonrpc2.CodeInvalidParams)
	}
}

func TestInfoAnswers(t *testing.T) {
	fake(t, nil)
	var d details
	if code, err := call(t, dial(t), "info", nil, &d); code != -1 {
		t.Fatal(err)
	}
	if d.Computer == "" || d.Machine == "" || d.CPU.Cores == 0 || d.Memory.Total == 0 || d.User != `PC\someone` {
		t.Fatalf("missing details: %+v", d)
	}
}
