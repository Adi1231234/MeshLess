// Package leave is MeshLess leaving a PC: telling the hub it is being uninstalled, and starting
// the uninstaller when the hub asks for it.
package leave

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// reportWait bounds the report: an unreachable hub must not hold the uninstall up.
const reportWait = 5 * time.Second

// Report tells the hub that MeshLess is being uninstalled from this device, with the device's own
// token. The hub then revokes that token (and drops the device if the site asked for this).
func Report(ctx context.Context, hub, id, token string) error {
	ctx, cancel := context.WithTimeout(ctx, reportWait)
	defer cancel()
	address := strings.TrimRight(hub, "/") + "/api/uninstalled?id=" + url.QueryEscape(id)
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, address, nil)
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("hub answered %s", response.Status)
	}
	return nil
}
