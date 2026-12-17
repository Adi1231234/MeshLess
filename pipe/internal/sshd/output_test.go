package sshd

import (
	"bytes"
	"testing"
	"time"
)

// slowClient takes each write only after a pause, as a client on a slow link does.
type slowClient struct {
	bytes.Buffer
	pause time.Duration
}

func (c *slowClient) Write(p []byte) (int, error) {
	time.Sleep(c.pause)
	return c.Buffer.Write(p)
}

// A command ended with output still in its pipe, and a program it left running holds the pipe
// open: a client slower than linger still gets all of that output.
func TestOutputWaitsForASlowClient(t *testing.T) {
	o, err := newOutput(50 * time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	defer o.child.Close() // the program left running
	client := &slowClient{pause: 100 * time.Millisecond}
	go o.copy(client)
	want := bytes.Repeat([]byte("x"), 3000)
	if _, err := o.child.Write(want); err != nil {
		t.Fatal(err)
	}
	o.end()
	<-o.done
	if !bytes.Equal(client.Bytes(), want) {
		t.Fatalf("the client got %d bytes of %d", client.Len(), len(want))
	}
}

// A program left running that keeps writing does not hold the command for longer than linger
// of waiting for it.
func TestOutputCutsAProgramLeftRunning(t *testing.T) {
	o, err := newOutput(200 * time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	defer o.child.Close()
	go o.copy(&bytes.Buffer{})
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		for {
			select {
			case <-stop:
				return
			case <-time.After(50 * time.Millisecond):
				_, _ = o.child.Write([]byte("still here\n"))
			}
		}
	}()
	o.end()
	select {
	case <-o.done:
	case <-time.After(2 * time.Second):
		t.Fatal("the output was not cut")
	}
}
