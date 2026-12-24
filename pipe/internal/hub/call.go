package hub

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/gorilla/websocket"
)

// client gives a hub that takes a request and never answers up after as long as Dial's own
// handshake: the service's context has no deadline, so it would wait for good.
var client = http.Client{Timeout: websocket.DefaultDialer.HandshakeTimeout}

// endpoint is path on the hub whose base URL is base, written with or without a trailing slash.
func endpoint(base, path string) string { return strings.TrimRight(base, "/") + path }

// socketURL is the WebSocket URL of path: wss:// for an https:// hub, ws:// for http://.
func socketURL(base, path string) string {
	return "ws" + strings.TrimPrefix(endpoint(base, path), "http")
}

// Call sends method to path, signed in with auth (nil: not signed in), and wants 200 OK. A JSON
// answer is decoded into out, unless out is nil.
func Call(ctx context.Context, method, base, path string, auth Auth, out any) error {
	req, err := http.NewRequestWithContext(ctx, method, endpoint(base, path), nil)
	if err != nil {
		return err
	}
	if auth != nil {
		if req.Header, err = auth(ctx); err != nil {
			return err
		}
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("hub answered %s", resp.Status)
	}
	if out == nil {
		return nil
	}
	return json.NewDecoder(resp.Body).Decode(out)
}
