package sshd

import (
	"io"
	"os"
	"sync"
	"time"
)

// output carries one of a command's output streams to the client through a pipe of its own.
// Once the command has ended, a program it left running may still hold the pipe open, so the
// pipe may then keep the copy waiting for linger in all before it is cut. Only waiting for the
// pipe counts: a slow client that is still taking the last output loses none of it (exec.Cmd's
// WaitDelay counts both, and threw away what still waited in the pipe).
type output struct {
	pipe, child *os.File // this end, and the command's end
	done        chan struct{}
	mu          sync.Mutex
	ended       bool
	left        time.Duration // what the pipe may still keep the copy waiting, once ended
	since       time.Time     // when the read in progress began to wait; zero for none
	cut         *time.Timer
}

func newOutput(linger time.Duration) (*output, error) {
	pipe, child, err := os.Pipe()
	if err != nil {
		return nil, err
	}
	return &output{pipe: pipe, child: child, done: make(chan struct{}), left: linger}, nil
}

// start copies to dst, once the command has started with child as its stream.
func (o *output) start(dst io.Writer) {
	_ = o.child.Close() // the command has its own copy now
	go o.copy(dst)
}

// abandon closes both ends: the command did not start.
func (o *output) abandon() {
	_ = o.child.Close()
	_ = o.pipe.Close()
	close(o.done)
}

func (o *output) copy(dst io.Writer) {
	defer close(o.done)
	defer o.pipe.Close() // also when the client is gone: the command's writes then fail
	buf := make([]byte, 32*1024)
	for {
		o.reading(true)
		n, err := o.pipe.Read(buf)
		o.reading(false)
		if n > 0 {
			if _, werr := dst.Write(buf[:n]); werr != nil {
				return
			}
		}
		if err != nil {
			return
		}
	}
}

// end says the command has ended; done closes once its output has all gone or was cut.
func (o *output) end() {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.ended = true
	if !o.since.IsZero() {
		o.since = time.Now()
		o.arm()
	}
}

func (o *output) reading(waits bool) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if waits {
		o.since = time.Now()
		if o.ended {
			o.arm()
		}
		return
	}
	if o.ended {
		o.left -= time.Since(o.since)
		o.cut.Stop()
	}
	o.since = time.Time{}
}

// arm cuts the pipe once the read in progress has used up what is left.
func (o *output) arm() {
	o.cut = time.AfterFunc(max(o.left, 0), func() { _ = o.pipe.Close() })
}
