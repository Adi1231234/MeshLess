// Package signal is the WebSocket to the hub: JSON signaling messages in and out, and a
// keepalive the hub answers without waking up.
package signal

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/pion/webrtc/v4"
)

const keepalive = 25 * time.Second

// Message is one signaling message. The hub routes on To and fills in From.
type Message struct {
	To        string                     `json:"to,omitempty"`
	From      string                     `json:"from,omitempty"`
	Type      string                     `json:"type"`
	Session   string                     `json:"session,omitempty"`
	SDP       *webrtc.SessionDescription `json:"sdp,omitempty"`
	Candidate *webrtc.ICECandidateInit   `json:"candidate,omitempty"`
	ICE       []webrtc.ICEServer         `json:"ice,omitempty"`
	Error     string                     `json:"error,omitempty"`
}

// Conn is an open WebSocket to the hub. In is closed when the socket ends.
type Conn struct {
	ws   *websocket.Conn
	mu   sync.Mutex
	In   chan Message
	done chan struct{}
}

// WebSocketURL turns the hub's https:// base URL into the wss:// URL of path.
func WebSocketURL(hub, path string) string {
	return strings.Replace(strings.TrimRight(hub, "/"), "http", "ws", 1) + path
}

// Dial opens path on the hub (e.g. "/ws/device?id=pc-1") with a bearer token.
func Dial(ctx context.Context, hub, path, token string) (*Conn, error) {
	header := http.Header{"Authorization": {"Bearer " + token}}
	ws, resp, err := websocket.DefaultDialer.DialContext(ctx, WebSocketURL(hub, path), header)
	if err != nil {
		if resp != nil {
			return nil, fmt.Errorf("hub refused %s: %s", path, resp.Status)
		}
		return nil, err
	}
	c := &Conn{ws: ws, In: make(chan Message, 64), done: make(chan struct{})}
	go c.read()
	go c.ping()
	return c, nil
}

// Send writes one message; safe from any goroutine.
func (c *Conn) Send(m Message) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.ws.WriteJSON(m)
}

// Close ends the socket; In is closed by the reader once it notices.
func (c *Conn) Close() { _ = c.ws.Close() }

// Done is closed when the socket has ended.
func (c *Conn) Done() <-chan struct{} { return c.done }

func (c *Conn) read() {
	defer close(c.done)
	defer close(c.In)
	for {
		_, data, err := c.ws.ReadMessage()
		if err != nil {
			return
		}
		var m Message
		if json.Unmarshal(data, &m) == nil && m.Type != "" { // "pong" and other noise are not JSON
			c.In <- m
		}
	}
}

func (c *Conn) ping() {
	ticker := time.NewTicker(keepalive)
	defer ticker.Stop()
	for {
		select {
		case <-c.done:
			return
		case <-ticker.C:
			c.mu.Lock()
			err := c.ws.WriteMessage(websocket.TextMessage, []byte("ping"))
			c.mu.Unlock()
			if err != nil {
				c.Close()
				return
			}
		}
	}
}
