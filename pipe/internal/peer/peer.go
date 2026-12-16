// Package peer builds WebRTC peer connections the way every MeshLess pipe needs them:
// detached data channels, UDP over IPv4 and IPv6, and only real network adapters.
package peer

import (
	"log"
	"net"
	"strings"

	"github.com/pion/webrtc/v4"
)

// Adapters whose addresses never lead to another site: offering them only slows ICE down.
var virtual = []string{"vethernet", "wsl", "hyper-v", "virtualbox", "vmware", "loopback",
	"docker", "tailscale", "zerotier", "wireguard", "npcap", "bluetooth"}

// newAPI is made per connection, because the address it allows can change between connections.
func newAPI() *webrtc.API {
	var se webrtc.SettingEngine
	se.DetachDataChannels()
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
	return webrtc.NewAPI(webrtc.WithSettingEngine(se))
}

// New makes a peer connection that hands each local ICE candidate to trickle, logs each state
// with the path in use, and then tells onState (which may be nil). Candidates are held back
// until the returned release is called: call it right after sending the offer or answer, so the
// other side never gets a candidate for a session it does not know yet.
func New(name string, ice []webrtc.ICEServer, trickle func(webrtc.ICECandidateInit),
	onState func(webrtc.PeerConnectionState)) (pc *webrtc.PeerConnection, release func(), err error) {
	pc, err = newAPI().NewPeerConnection(webrtc.Configuration{ICEServers: ice})
	if err != nil {
		return nil, nil, err
	}
	held := &holder{send: trickle}
	pc.OnICECandidate(func(c *webrtc.ICECandidate) {
		if c != nil {
			held.add(c.ToJSON())
		}
	})
	pc.OnConnectionStateChange(func(s webrtc.PeerConnectionState) {
		log.Printf("%s: %s%s", name, s, path(pc, s))
		if onState != nil {
			onState(s)
		}
	})
	return pc, held.release, nil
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

// path describes the candidate pair in use once connected: which addresses, and whether relayed.
func path(pc *webrtc.PeerConnection, s webrtc.PeerConnectionState) string {
	if s != webrtc.PeerConnectionStateConnected || pc.SCTP() == nil {
		return ""
	}
	pair, err := pc.SCTP().Transport().ICETransport().GetSelectedCandidatePair()
	if err != nil || pair == nil {
		return ""
	}
	return " via " + pair.Local.String() + " <-> " + pair.Remote.String()
}
