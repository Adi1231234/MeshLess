// Package leave is MeshLess leaving a PC: telling the hub it is being uninstalled, and starting
// the uninstaller when the hub asks for it.
package leave

import (
	"context"
	"net/http"
	"net/url"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

// reportWait bounds the report: an unreachable hub must not hold the uninstall up.
const reportWait = 5 * time.Second

// Report tells the hub that MeshLess is being uninstalled from this device, signed in as the
// device (its token or its key). The hub then lets it in no more (and drops the device if the
// site asked for this).
func Report(ctx context.Context, hubURL, id string, auth hub.Auth) error {
	ctx, cancel := context.WithTimeout(ctx, reportWait)
	defer cancel()
	return hub.Call(ctx, http.MethodPost, hubURL, "/api/uninstalled?id="+url.QueryEscape(id), auth, nil)
}
