package serve

import (
	"context"
	"errors"
	"log"
	"net/url"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

// dial opens the device's socket, with its token while it has one, else with its key. A token
// the hub refuses is tried again as the key: the hub may have taken the key while the pipe
// stopped before it could drop the token (moveToKey).
func (d *device) dial(ctx context.Context) (*hub.Conn, error) {
	path := "/ws/device?" + url.Values{"id": {d.cfg.ID}, "v": {d.cfg.Version}}.Encode()
	auth, err := d.cfg.Auth()
	if err != nil {
		return nil, err
	}
	conn, err := hub.Dial(ctx, d.cfg.Hub, path, auth)
	if d.cfg.Token == "" || !errors.Is(err, hub.ErrRemoved) {
		return conn, err
	}
	key, keyErr := d.cfg.Key()
	if keyErr != nil {
		return nil, err
	}
	if conn, keyErr = hub.Dial(ctx, d.cfg.Hub, path, hub.Signed(d.cfg.Hub, d.cfg.ID, key)); keyErr != nil {
		return nil, err
	}
	d.keyTaken()
	return conn, nil
}

// moveToKey asks the hub, on a socket opened with the token, to take the device key in the
// token's place (docs/protocol.md, "Moving a device with a token to its key"). The token stays
// until the hub says it has the key (keyTaken); until then each new connection asks again.
func (d *device) moveToKey(conn *hub.Conn) {
	if d.cfg.Token == "" {
		return
	}
	key, err := d.cfg.Key()
	if err == nil {
		err = conn.Send(hub.RegisterKey(d.cfg.Hub, d.cfg.ID, key))
	}
	if err != nil {
		log.Printf("hub: the device key was not sent: %v", err)
	}
}

// keyTaken: the hub has the device key and refuses the token from now on, so the token goes.
// Should it stay in the config file, the next start finds it refused and signs in with the key.
func (d *device) keyTaken() {
	if d.cfg.Token == "" {
		return
	}
	log.Printf("hub: signs in with the device key from now on")
	d.cfg.Token = ""
	if err := d.cfg.dropToken(); err != nil {
		log.Printf("hub: the token could not be dropped from %s: %v", d.cfg.Path, err)
	}
}
