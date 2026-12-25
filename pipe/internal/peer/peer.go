// Package peer builds WebRTC peer connections the way every MeshLess pipe needs them:
// detached data channels, UDP over IPv4 and IPv6, and only real network adapters.
package peer

import (
	"log"
	"net"
	"strings"
	"time"

	"github.com/pion/webrtc/v4"
)

// Adapters whose addresses never lead to another site: offering them only slows ICE down.
var virtual = []string{"vethernet", "wsl", "hyper-v", "virtualbox", "vmware", "loopback",
	"docker", "tailscale", "zerotier", "wireguard", "npcap", "bluetooth"}

// resendAtMost is the longest wait before lost data is sent again (docs/findings.md, "Lossy lines").
const resendAtMost = 3 * time.Second

// settings are made per connection, because the address they allow can change between connections.
func settings() webrtc.SettingEngine {
	var se webrtc.SettingEngine
	se.DetachDataChannels()
	se.SetSCTPRTOMax(resendAtMost)
	se.SetNetworkTypes([]webrtc.NetworkType{webrtc.NetworkTypeUDP4, webrtc.NetworkTypeUDP6})
	// Windows keeps many temporary IPv6 addresses per adapter; offering all of them makes
	// thousands of candidate pairs and slows ICE to a crawl. Offer the one Windows would use.
	v6 := preferredIPv6()
	se.SetIPFilter(func(ip net.IP) bool { return ip.To4() != nil || (v6 != nil && ip.Equal(v6)) })
	se.SetInterfaceFilter(func(name string) bool {
		lower := strings.ToLower(name)
		for _, v := range virtual {
			if strings.Contains(lower, v) {
				return false
			}
		}
		return true
	})
	return se
}

// New makes a peer connection that sends each local ICE candidate with trickle, logs each state
// with the path in use or, once failed, the Facts, and then tells onState (which may be nil).
func New(name string, ice []webrtc.ICEServer, trickle func(webrtc.ICECandidateInit) error,
	onState func(webrtc.PeerConnectionState)) (*Conn, error) {
	api := webrtc.NewAPI(webrtc.WithSettingEngine(settings()))
	pc, err := api.NewPeerConnection(webrtc.Configuration{ICEServers: ice})
	if err != nil {
		return nil, err
	}
	c := &Conn{PeerConnection: pc}
	c.held.send = func(found webrtc.ICECandidateInit) { c.tally.send(found.Candidate, trickle(found)) }
	pc.OnICECandidate(func(found *webrtc.ICECandidate) {
		if found != nil {
			c.held.add(found.ToJSON())
		}
	})
	pc.OnConnectionStateChange(func(s webrtc.PeerConnectionState) {
		log.Printf("%s: %s%s", name, s, c.detail(s))
		if onState != nil {
			onState(s)
		}
	})
	return c, nil
}

// preferredIPv6 is the source address the OS picks to reach the IPv6 internet, or nil without
// IPv6. Connecting a UDP socket only chooses a route; nothing is sent.
func preferredIPv6() net.IP {
	conn, err := net.Dial("udp6", "[2001:4860:4860::8888]:53")
	if err != nil {
		return nil
	}
	defer conn.Close()
	ip := conn.LocalAddr().(*net.UDPAddr).IP
	if !ip.IsGlobalUnicast() {
		return nil
	}
	return ip
}
