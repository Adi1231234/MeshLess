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

// Report tells the hub that MeshLess is being uninstalled from this device, with the device's own
// token. The hub then revokes that token (and drops the device if the site asked for this).
func Report(ctx context.Context, hubURL, id, token string) error {
	ctx, cancel := context.WithTimeout(ctx, reportWait)
	defer cancel()
	return hub.Call(ctx, http.MethodPost, hubURL, "/api/uninstalled?id="+url.QueryEscape(id), token, nil)
}
