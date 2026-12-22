// Package hubtest is a hub for tests: devices that sign in with their key, nonces and PCs asking
// to join, as docs/protocol.md has them (the real one: worker/src/enroll/).
package hubtest

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/gorilla/websocket"
)

// Hub is the test's hub.
type Hub struct {
	*httptest.Server
	mu      sync.Mutex
	devices map[string]string // device id: its public key
	nonces  map[string]bool   // given out, not yet used
	asking  *websocket.Conn   // the PC asking to join, if one is
	askKey  string
	// Connected hears the device id of each device socket the hub opens.
	Connected chan string
	// Events hears each event a device reports of itself.
	Events chan hub.Message
	// Asked hears each request to join: its query (computer, user, windows, v).
	Asked chan map[string]string
}

// New starts a hub with no devices; it stops with the test.
func New(t *testing.T) *Hub {
	h := &Hub{devices: map[string]string{}, nonces: map[string]bool{}, Connected: make(chan string, 16),
		Events: make(chan hub.Message, 16),
		Asked:  make(chan map[string]string, 16)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/challenge", h.challenge)
	mux.HandleFunc("GET /ws/device", h.device)
	mux.HandleFunc("GET /ws/enroll", h.enroll)
	mux.HandleFunc("POST /api/uninstalled", h.uninstalled)
	h.Server = httptest.NewServer(mux)
	t.Cleanup(h.Close)
	return h
}

// Put makes device id, with key (base64url) as its public key.
func (h *Hub) Put(id, key string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.devices[id] = key
}

// signedIn is the key that signed r in as device id ("" when asking to join), or "" when none did.
func (h *Hub) signedIn(r *http.Request, id string) string {
	parts := strings.Split(strings.TrimPrefix(r.Header.Get("Authorization"), "Ed25519 "), ".")
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(parts) != 3 || !h.nonces[parts[1]] {
		return ""
	}
	delete(h.nonces, parts[1])
	if !verify(parts[0], parts[2], "meshless-device-auth-v1", "http://"+r.Host, id, parts[1]) {
		return ""
	}
	if known, ok := h.devices[id]; id != "" && (!ok || known != parts[0]) {
		return ""
	}
	return parts[0]
}

func (h *Hub) challenge(w http.ResponseWriter, _ *http.Request) {
	nonce := base64.RawURLEncoding.EncodeToString([]byte(rand.Text()))
	h.mu.Lock()
	h.nonces[nonce] = true
	h.mu.Unlock()
	_ = json.NewEncoder(w).Encode(map[string]string{"nonce": nonce})
}

func (h *Hub) uninstalled(w http.ResponseWriter, r *http.Request) {
	if h.signedIn(r, r.URL.Query().Get("id")) == "" {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
	}
}

// verify: signature is key's signature of lines joined by LF.
func verify(key, signature string, lines ...string) bool {
	public, err1 := base64.RawURLEncoding.DecodeString(key)
	signed, err2 := base64.RawURLEncoding.DecodeString(signature)
	return err1 == nil && err2 == nil && len(public) == ed25519.PublicKeySize &&
		ed25519.Verify(public, []byte(strings.Join(lines, "\n")), signed)
}
