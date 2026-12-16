package forward

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/Adi1231234/meshless/pipe/internal/signal"
	"github.com/pion/webrtc/v4"
)

// await feeds the device's answer and candidates in until the first data channel opens.
func await(ctx context.Context, pc *webrtc.PeerConnection, hub *signal.Conn, opened <-chan struct{}) error {
	timeout := time.After(connectTimeout)
	for {
		select {
		case <-opened:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		case <-timeout:
			return errors.New("no direct path to the device was found in time")
		case m, ok := <-hub.In:
			if !ok {
				return errors.New("the hub closed the connection")
			}
			if err := apply(pc, m); err != nil {
				return err
			}
		}
	}
}

func apply(pc *webrtc.PeerConnection, m signal.Message) error {
	switch m.Type {
	case "answer":
		return pc.SetRemoteDescription(*m.SDP)
	case "candidate":
		if m.Candidate != nil {
			return pc.AddICECandidate(*m.Candidate)
		}
	case "error":
		if m.Error == "unreachable" {
			return fmt.Errorf("%s is not connected to the hub", strings.TrimPrefix(m.To, "device:"))
		}
		return fmt.Errorf("device: %s", m.Error)
	}
	return nil
}

// fetchICE asks the hub which STUN and TURN servers to use, so both sides use the same ones.
func fetchICE(ctx context.Context, hub, token string) ([]webrtc.ICEServer, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(hub, "/")+"/api/ice", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("hub: %s", resp.Status)
	}
	var ice []webrtc.ICEServer
	return ice, json.NewDecoder(resp.Body).Decode(&ice)
}
