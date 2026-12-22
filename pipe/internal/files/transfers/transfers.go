// Package transfers reports each file that an SFTP session sent or received. pkg/sftp's server
// has no hook for that, so it reads the session's own packets as they pass by (SFTP version 3,
// draft-ietf-secsh-filexfer-02).
package transfers

import (
	"encoding/binary"
	"io"
	"sync"

	"golang.org/x/crypto/ssh"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
)

// The packet types that matter here, and the open flag for writing.
const (
	typeOpen, typeClose, typeRead, typeWrite = 3, 4, 5, 6
	typeStatus, typeHandle, typeData         = 101, 102, 103

	flagWrite = 2
)

// Session is an SFTP session's stream, watched on its way to and from the server.
type Session struct {
	io.ReadWriteCloser
	in, out packets

	mu    sync.Mutex
	asked map[uint32]request // not answered yet, by request id
	open  map[string]*file   // by handle
	log   tally
}

// request is one that opens, moves or closes a file.
type request struct {
	kind byte
	file *file
	size uint32 // typeWrite: the bytes it carries
}

type file struct {
	path, handle string
	received     bool   // by the PC; else sent
	size         uint64 // the bytes moved so far
}

// Watch reports the files moved on rw, once the server reads and writes the Session in its place.
func Watch(rw io.ReadWriteCloser, report event.Report) *Session {
	s := &Session{ReadWriteCloser: rw, asked: map[uint32]request{}, open: map[string]*file{},
		log: tally{report: report}}
	s.in.on, s.out.on = s.request, s.answer
	return s
}

func (s *Session) Read(b []byte) (int, error) {
	n, err := s.ReadWriteCloser.Read(b)
	s.in.add(b[:n])
	return n, err
}

// Write looks at the answers before the client has them, so before it can use an id again.
func (s *Session) Write(b []byte) (int, error) {
	s.out.add(b)
	return s.ReadWriteCloser.Write(b)
}

// End reports what the session left open, as cut, and the files not reported one by one.
func (s *Session) End() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, f := range s.open {
		s.log.moved(f, true)
	}
	s.log.end()
}

func (s *Session) request(p []byte) {
	if len(p) == 0 {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if p[0] == typeOpen {
		var m struct {
			ID    uint32 `sshtype:"3"`
			Path  string
			Flags uint32
			Rest  []byte `ssh:"rest"`
		}
		if ssh.Unmarshal(p, &m) == nil {
			s.asked[m.ID] = request{kind: typeOpen, file: &file{path: m.Path, received: m.Flags&flagWrite != 0}}
		}
		return
	}
	var m struct {
		ID     uint32 `sshtype:"4|5|6"`
		Handle string
		Rest   []byte `ssh:"rest"` // a write's: its offset (8 bytes), length and data
	}
	if ssh.Unmarshal(p, &m) != nil || s.open[m.Handle] == nil { // e.g. a folder's
		return
	}
	r := request{kind: p[0], file: s.open[m.Handle]}
	if r.kind == typeWrite && len(m.Rest) >= 12 {
		r.size = binary.BigEndian.Uint32(m.Rest[8:])
	}
	s.asked[m.ID] = r
}

func (s *Session) answer(p []byte) {
	if len(p) < 9 { // type, id, and a status code or the length of a handle or of data
		return
	}
	id, value := binary.BigEndian.Uint32(p[1:]), binary.BigEndian.Uint32(p[5:])
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.asked[id]
	if !ok {
		return
	}
	delete(s.asked, id)
	switch {
	case r.kind == typeOpen && p[0] == typeHandle:
		r.file.handle = string(p[9:])
		s.open[r.file.handle] = r.file
	case r.kind == typeRead && p[0] == typeData:
		r.file.size += uint64(value)
	case r.kind == typeWrite && p[0] == typeStatus && value == 0:
		r.file.size += uint64(r.size)
	case r.kind == typeClose:
		delete(s.open, r.file.handle)
		s.log.moved(r.file, value != 0)
	}
}
