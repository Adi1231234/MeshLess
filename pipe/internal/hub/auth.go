package hub

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"net/http"
	"net/url"
	"strings"
)

// The contexts a device key signs under (docs/protocol.md, "Adding a PC by approval").
const (
	authContext     = "meshless-device-auth-v1"
	registerContext = "meshless-device-register-v1"
)

// Auth is the Authorization header of one request to the hub, made fresh for each.
type Auth func(ctx context.Context) (http.Header, error)

// Bearer signs in with a device's or a client's token.
func Bearer(token string) Auth {
	return func(context.Context) (http.Header, error) {
		return http.Header{"Authorization": {"Bearer " + token}}, nil
	}
}

// Signed signs in with a device key: device id, or "" to ask to join, signs a nonce the hub at
// base has just given out, so the header works once and only on this hub.
func Signed(base, id string, key ed25519.PrivateKey) Auth {
	return func(ctx context.Context) (http.Header, error) {
		var challenge struct{ Nonce string }
		if err := Call(ctx, http.MethodGet, base, "/api/challenge", nil, &challenge); err != nil {
			return nil, err
		}
		signature := sign(key, authContext, origin(base), id, challenge.Nonce)
		value := "Ed25519 " + PublicKey(key) + "." + challenge.Nonce + "." + signature
		return http.Header{"Authorization": {value}}, nil
	}
}

// RegisterKey is the message that moves device id, signed in with its token, to key.
func RegisterKey(base, id string, key ed25519.PrivateKey) Message {
	public := PublicKey(key)
	return Message{To: "hub", Type: "register-key", Key: public,
		Signature: sign(key, registerContext, origin(base), id, public)}
}

// PublicKey is key's public half as the hub keeps it: base64url without padding.
func PublicKey(key ed25519.PrivateKey) string {
	return encode(key.Public().(ed25519.PublicKey))
}

// sign is key's signature of lines joined by LF, with none at the end.
func sign(key ed25519.PrivateKey, lines ...string) string {
	return encode(ed25519.Sign(key, []byte(strings.Join(lines, "\n"))))
}

func encode(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// origin is the hub's origin as it sees itself: scheme and host in lowercase, a port only when
// not the scheme's default.
func origin(base string) string {
	u, err := url.Parse(base)
	if err != nil {
		return ""
	}
	scheme, host, port := strings.ToLower(u.Scheme), strings.ToLower(u.Hostname()), u.Port()
	if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	if port != "" && !(scheme == "https" && port == "443" || scheme == "http" && port == "80") {
		host += ":" + port
	}
	return scheme + "://" + host
}
