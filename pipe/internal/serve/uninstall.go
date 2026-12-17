package serve

import (
	"log"

	"github.com/Adi1231234/MeshLess/pipe/internal/leave"
	"github.com/Adi1231234/MeshLess/pipe/internal/signal"
)

var startUninstall = leave.Start

// uninstall follows the hub's word to uninstall MeshLess from this PC (the site removed it), once.
// Only the hub's own message counts: the hub stamps a client's message with that client's id.
func (d *device) uninstall(m signal.Message) {
	if m.From != "hub" {
		return
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.uninstalling {
		return
	}
	if err := startUninstall(); err != nil {
		log.Printf("uninstall: %v", err)
		return
	}
	log.Printf("uninstall: started, as the hub asked")
	d.uninstalling = true
}
