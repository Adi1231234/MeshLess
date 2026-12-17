// Package hub is how the pipe reaches the hub: a WebSocket for the signaling messages, with a
// keepalive the hub answers without waking up, and authenticated HTTP calls (call.go).
package hub

import (
	"context"
	"encoding/json"
	"fmt"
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

// Conn is an open WebSocket to the hub.
type Conn struct {
	ws     *websocket.Conn
	mu     sync.Mutex // one writer at a time
	in     chan Message
	closed chan struct{}
	once   sync.Once
}

// Dial opens path on the hub at base (e.g. "/ws/device?id=pc-1") with a bearer token.
func Dial(ctx context.Context, base, path, token string) (*Conn, error) {
	ws, resp, err := websocket.DefaultDialer.DialContext(ctx, socketURL(base, path), auth(token))
	if err != nil {
		if resp != nil {
			return nil, fmt.Errorf("hub refused %s: %s", path, resp.Status)
		}
		return nil, err
	}
	c := &Conn{ws: ws, in: make(chan Message, 64), closed: make(chan struct{})}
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

// In delivers the hub's messages, and is closed once the socket has ended.
func (c *Conn) In() <-chan Message { return c.in }

// Close ends the socket. A message nobody takes from In then no longer holds the reader up.
func (c *Conn) Close() {
	c.once.Do(func() {
		close(c.closed)
		_ = c.ws.Close()
	})
}

func (c *Conn) read() {
	defer close(c.in)
	defer c.Close() // the hub ended it: stops the keepalive too
	for {
		_, data, err := c.ws.ReadMessage()
		if err != nil {
			return
		}
		var m Message
		if json.Unmarshal(data, &m) != nil || m.Type == "" { // "pong" and other noise are not JSON
			continue
		}
		select {
		case c.in <- m:
		case <-c.closed:
			return
		}
	}
}

func (c *Conn) ping() {
	ticker := time.NewTicker(keepalive)
	defer ticker.Stop()
	for {
		select {
		case <-c.closed:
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
