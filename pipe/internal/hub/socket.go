// Package hub is how the pipe reaches the hub: a WebSocket for the signaling messages, with a
// keepalive the hub answers without waking up, and authenticated HTTP calls (call.go).
// ended.go names why the hub refused or ended a socket.
package hub

import (
	"context"
	"encoding/json"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// keepalive is how often a ping goes out. The hub answers each, so a socket that hears
// nothing for silence is dead even though the system has not noticed yet.
const (
	keepalive = 25 * time.Second
	silence   = 2 * keepalive
)

// Conn is an open WebSocket to the hub.
type Conn struct {
	ws     *websocket.Conn
	mu     sync.Mutex // one writer at a time
	in     chan Message
	closed chan struct{}
	once   sync.Once
	err    error // why the socket ended; read once In is closed
}

// Dial opens path on the hub at base (e.g. "/ws/device?id=pc-1"), signed in with auth.
func Dial(ctx context.Context, base, path string, auth Auth) (*Conn, error) {
	header, err := auth(ctx)
	if err != nil {
		return nil, err
	}
	ws, resp, err := websocket.DefaultDialer.DialContext(ctx, socketURL(base, path), header)
	if err != nil {
		if resp != nil {
			return nil, refused(path, resp)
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

// Err is why the socket ended (ErrReplaced, ErrRemoved, or what broke it), once In is closed.
func (c *Conn) Err() error { return c.err }

// Route is "local -> remote" for the socket's own addresses (IPv4 or IPv6, with ports), so a log
// can tell a change on this machine's network from a restart on the hub's side.
func (c *Conn) Route() string {
	return c.ws.LocalAddr().String() + " -> " + c.ws.RemoteAddr().String()
}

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
		_ = c.ws.SetReadDeadline(time.Now().Add(silence))
		_, data, err := c.ws.ReadMessage()
		if err != nil {
			c.err = ended(err)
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
