package bridge

import (
	"bytes"
	"io"
	"net"
	"testing"
	"time"

	"github.com/pion/webrtc/v4"
)

// connected returns the two ends of a data channel between two peer connections in this
// process, both detached, and the peer connections they are on.
func connected(t *testing.T) (dc *webrtc.DataChannel, near, far io.ReadWriteCloser, pcs [2]*webrtc.PeerConnection) {
	t.Helper()
	var se webrtc.SettingEngine
	se.DetachDataChannels()
	se.SetIncludeLoopbackCandidate(true)
	se.SetNetworkTypes([]webrtc.NetworkType{webrtc.NetworkTypeUDP4})
	api := webrtc.NewAPI(webrtc.WithSettingEngine(se))
	a, err := api.NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		t.Fatal(err)
	}
	b, err := api.NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = a.Close(); _ = b.Close() })
	farEnd := make(chan io.ReadWriteCloser, 1)
	b.OnDataChannel(func(d *webrtc.DataChannel) {
		d.OnOpen(func() { raw, _ := d.Detach(); farEnd <- raw })
	})
	dc, _ = a.CreateDataChannel("ssh", nil)
	opened := make(chan struct{})
	dc.OnOpen(func() { close(opened) })
	exchange(t, a, b)
	select {
	case <-opened:
	case <-time.After(10 * time.Second):
		t.Fatal("the data channel did not open")
	}
	near, _ = dc.Detach()
	return dc, near, <-farEnd, [2]*webrtc.PeerConnection{a, b}
}

// exchange gives each side the other's full description, candidates included.
func exchange(t *testing.T, a, b *webrtc.PeerConnection) {
	t.Helper()
	describe := func(pc *webrtc.PeerConnection, sdp webrtc.SessionDescription, err error) webrtc.SessionDescription {
		if err == nil {
			gathered := webrtc.GatheringCompletePromise(pc)
			err = pc.SetLocalDescription(sdp)
			<-gathered
		}
		if err != nil {
			t.Fatal(err)
		}
		return *pc.LocalDescription()
	}
	offer, err := a.CreateOffer(nil)
	if err = b.SetRemoteDescription(describe(a, offer, err)); err != nil {
		t.Fatal(err)
	}
	answer, err := b.CreateAnswer(nil)
	if err = a.SetRemoteDescription(describe(b, answer, err)); err != nil {
		t.Fatal(err)
	}
}

// tcpPair is both ends of a loopback TCP connection: a stream whose ReadFrom would read in
// pieces smaller than one data channel message.
func tcpPair(t *testing.T) (net.Conn, net.Conn) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	client, err := net.Dial("tcp", ln.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	server, err := ln.Accept()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = client.Close(); _ = server.Close() })
	return client, server
}

// Run carries a stream both ways, a whole message of the largest size at a time.
func TestRunCarriesBothWays(t *testing.T) {
	dc, near, far, _ := connected(t)
	stream, conn := tcpPair(t)
	go Run(dc, near, conn, Bulk)

	big := bytes.Repeat([]byte("from the far side "), inbox/18) // one message, nearly inbox
	if _, err := far.Write(big); err != nil {
		t.Fatal(err)
	}
	got := make([]byte, len(big))
	if _, err := io.ReadFull(stream, got); err != nil || !bytes.Equal(got, big) {
		t.Fatalf("the far side's message arrived as %d bytes, %v", len(got), err)
	}

	sent := bytes.Repeat([]byte("to the far side "), 20000)
	go func() { _, _ = stream.Write(sent) }()
	var received bytes.Buffer
	buf := make([]byte, inbox)
	for received.Len() < len(sent) {
		n, err := far.Read(buf)
		if err != nil {
			t.Fatalf("after %d bytes: %v", received.Len(), err)
		}
		received.Write(buf[:n])
	}
	if !bytes.Equal(received.Bytes(), sent) {
		t.Fatal("the stream arrived changed")
	}
}
