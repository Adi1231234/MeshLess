package serve

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/url"
	"os"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/session"
	"github.com/shirou/gopsutil/v4/host"
)

// errTurnedDown: the site's person rejected this PC's request to join, or no one answered it in
// time. The PC does not ask again until its service starts again.
var errTurnedDown = errors.New("the hub did not let this PC in")

// join asks the hub to let this PC in, with its device key, and waits for the answer
// (docs/protocol.md, "Asking to join"). Once it is let in, it keeps its new id. up: the socket
// was open before it ended.
func (d *device) join(ctx context.Context) (up bool, err error) {
	key, err := d.cfg.Key()
	if err != nil {
		return false, err
	}
	path := "/ws/enroll?" + details(d.cfg.Version).Encode()
	conn, err := hub.Dial(ctx, d.cfg.Hub, path, hub.Signed(d.cfg.Hub, "", key))
	if err != nil {
		return false, err
	}
	defer conn.Close()
	stop := context.AfterFunc(ctx, conn.Close)
	defer stop()
	for m := range conn.In() {
		switch {
		case m.From != "hub":
		case m.Type == "pending":
			log.Printf("hub: asked to join as request %s; approve it on the site", m.Request)
		case m.Type == "approved" && m.ID != "":
			d.admitted(m.ID)
			return true, nil
		case m.Type == "rejected" || m.Type == "expired":
			return true, fmt.Errorf("%w (%s)", errTurnedDown, m.Type)
		}
	}
	return true, conn.Err()
}

// admitted takes id as this PC's own. Should it not reach the config file, the PC asks again at
// its next start, and the hub answers with the same id at once.
func (d *device) admitted(id string) {
	log.Printf("hub: let in as %s", id)
	d.cfg.ID = id
	if err := d.cfg.keepID(id); err != nil {
		log.Printf("hub: the id could not be kept in %s: %v", d.cfg.Path, err)
	}
}

// details are what the site's person sees of a PC that asks to join. One Windows would not tell
// is left empty, and the hub says what it needs.
func details(version string) url.Values {
	computer, _ := os.Hostname()
	platform, _, release, _ := host.PlatformInformation()
	user, _ := session.SignedIn()
	return url.Values{"computer": {computer}, "user": {user}, "windows": {platform + " " + release},
		"v": {version}}
}
