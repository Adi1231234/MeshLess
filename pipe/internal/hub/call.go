package hub

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

// endpoint is path on the hub whose base URL is base, written with or without a trailing slash.
func endpoint(base, path string) string { return strings.TrimRight(base, "/") + path }

// socketURL is the WebSocket URL of path: wss:// for an https:// hub, ws:// for http://.
func socketURL(base, path string) string {
	return "ws" + strings.TrimPrefix(endpoint(base, path), "http")
}

// auth is the header that carries a device's or a client's token.
func auth(token string) http.Header { return http.Header{"Authorization": {"Bearer " + token}} }

// Call sends method to path with token and wants 200 OK. A JSON answer is decoded into out,
// unless out is nil.
func Call(ctx context.Context, method, base, path, token string, out any) error {
	req, err := http.NewRequestWithContext(ctx, method, endpoint(base, path), nil)
	if err != nil {
		return err
	}
	req.Header = auth(token)
	resp, err := http.DefaultClient.Do(req)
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
