package transfers

import "encoding/binary"

// headMax is how much of a packet is kept to read it: all of any but a large write or answer.
const headMax = 64 << 10

// packets cuts one direction of an SFTP stream, seen in pieces of any size, into its packets (a
// 4-byte length, then that many bytes) and calls on with the start of each.
type packets struct {
	on    func(head []byte)
	size  [4]byte
	sized int // how many bytes of size arrived
	left  int // what is still to come of the packet
	head  []byte
}

func (p *packets) add(b []byte) {
	for len(b) > 0 {
		if p.sized < len(p.size) {
			n := copy(p.size[p.sized:], b)
			p.sized, b = p.sized+n, b[n:]
			if p.sized < len(p.size) {
				return
			}
			p.left, p.head = int(binary.BigEndian.Uint32(p.size[:])), p.head[:0]
		}
		n := min(len(b), p.left)
		p.head = append(p.head, b[:min(n, headMax-len(p.head))]...)
		p.left, b = p.left-n, b[n:]
		if p.left == 0 {
			p.sized = 0
			p.on(p.head)
		}
	}
}
