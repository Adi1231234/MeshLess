// Package control answers the site's requests on a "control" data channel: JSON-RPC 2.0
// (sourcegraph/jsonrpc2), each object followed by a newline (docs/protocol.md). Every method
// runs in the service, as SYSTEM; "message" shows its window in the signed-in user's session.
package control

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"

	"github.com/sourcegraph/jsonrpc2"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
)

// Application error codes, beside JSON-RPC's own (docs/protocol.md).
const (
	codeConfirm = 1 // a power request without confirm: nothing was done
	codeFailed  = 2 // Windows refused or failed: the message says why
)

// A method takes the request's params (nil when it has none) and returns its result.
type method func(params json.RawMessage) (any, error)

var methods = map[string]method{
	"info":    info,
	"message": message,
	"power":   power,
}

// Serve answers requests on conn until it ends, each request on its own goroutine, so a
// message waiting for its answer holds nothing else up. A power action done goes to report.
func Serve(conn io.ReadWriteCloser, report event.Report) {
	stream := jsonrpc2.NewBufferedStream(conn, jsonrpc2.PlainObjectCodec{})
	handler := jsonrpc2.HandlerWithError(handle(report)).SuppressErrClosed()
	quiet := jsonrpc2.SetLogger(log.New(io.Discard, "", 0))
	c := jsonrpc2.NewConn(context.Background(), stream, jsonrpc2.AsyncHandler(handler), quiet)
	<-c.DisconnectNotify()
}

func handle(report event.Report) func(context.Context, *jsonrpc2.Conn, *jsonrpc2.Request) (any, error) {
	return func(_ context.Context, _ *jsonrpc2.Conn, req *jsonrpc2.Request) (any, error) {
		result, err := dispatch(req)
		if plan, ok := result.(powerPlan); ok && err == nil {
			report(event.Power, event.Detail{"action": plan.Action})
		}
		return result, err
	}
}

func dispatch(req *jsonrpc2.Request) (any, error) {
	m, ok := methods[req.Method]
	if !ok {
		return nil, &jsonrpc2.Error{Code: jsonrpc2.CodeMethodNotFound, Message: "no method " + req.Method}
	}
	var params json.RawMessage
	if req.Params != nil {
		params = *req.Params
	}
	result, err := m(params)
	var rpc *jsonrpc2.Error
	if err != nil && !errors.As(err, &rpc) {
		err = &jsonrpc2.Error{Code: codeFailed, Message: err.Error()}
	}
	return result, err
}

// decode reads params into v; fields v does not have are ignored, as everywhere in the protocol.
func decode(params json.RawMessage, v any) error {
	if len(params) == 0 {
		return nil
	}
	if err := json.Unmarshal(params, v); err != nil {
		return invalid(err.Error())
	}
	return nil
}

func invalid(why string) error {
	return &jsonrpc2.Error{Code: jsonrpc2.CodeInvalidParams, Message: why}
}
