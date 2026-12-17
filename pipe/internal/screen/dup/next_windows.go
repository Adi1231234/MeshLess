package dup

import (
	"image"
	"time"
	"unsafe"

	d3d "github.com/kirides/go-d3d"
	"github.com/kirides/go-d3d/d3d11"
	"github.com/kirides/go-d3d/dxgi"
	"github.com/kirides/go-d3d/outputduplication/swizzle"
)

// Next waits up to timeout for the picture on the monitor to change. It returns the whole
// monitor as it shows it, which stays valid until the next call, and the regions moved since
// the last call, in the order Windows moved them (none on a rotated monitor). changed is false when the time ran out or only the mouse
// pointer moved. An error means the duplication ended: Close it and Open another.
func (d *Duplicator) Next(timeout time.Duration) (img *image.RGBA, moves []Move, changed bool,
	err error) {
	var info dxgi.DXGI_OUTDUPL_FRAME_INFO
	var desktop *dxgi.IDXGIResource
	hr := d3d.HRESULT(d.output.AcquireNextFrame(uint32(timeout.Milliseconds()), &info, &desktop))
	if hr == d3d.DXGI_ERROR_WAIT_TIMEOUT {
		return nil, nil, false, nil
	}
	if hr.Failed() {
		return nil, nil, false, hr
	}
	defer d.output.ReleaseFrame()
	defer desktop.Release()
	if info.LastPresentTime == 0 { // Windows' sign that the picture did not change
		return nil, nil, false, nil
	}
	if moves, err = d.readMoves(info.TotalMetadataBufferSize); err != nil {
		return nil, nil, false, err
	}
	if err = d.copyDesktop(desktop); err != nil {
		return nil, nil, false, err
	}
	if d.img == nil {
		return d.raw, moves, true, nil
	}
	rotate(d.img, d.raw, d.rotation) // the moves are in the unrotated picture: dropped
	return d.img, nil, true, nil
}

func (d *Duplicator) readMoves(metadata uint32) ([]Move, error) {
	if metadata == 0 {
		return nil, nil
	}
	// The metadata holds the dirty rectangles too, so it has room for every move; Windows
	// refuses an empty buffer even when there is no move.
	need := 1 + metadata/uint32(unsafe.Sizeof(dxgi.DXGI_OUTDUPL_MOVE_RECT{}))
	if uint32(len(d.moves)) < need {
		d.moves = make([]dxgi.DXGI_OUTDUPL_MOVE_RECT, need)
	}
	if err := check(d.output.GetFrameMoveRects(d.moves, &need)); err != nil {
		return nil, err
	}
	moves := make([]Move, need)
	for i, m := range d.moves[:need] {
		moves[i] = Move{From: image.Pt(int(m.Src.X), int(m.Src.Y)),
			To: image.Rect(int(m.Dest.Left), int(m.Dest.Top), int(m.Dest.Right), int(m.Dest.Bottom))}
	}
	return moves, nil
}

// copyDesktop copies the frame into d.raw through the staging texture, as RGBA.
func (d *Duplicator) copyDesktop(desktop *dxgi.IDXGIResource) error {
	var texture *d3d11.ID3D11Texture2D
	if err := check(desktop.QueryInterface(d3d11.IID_ID3D11Texture2D, &texture)); err != nil {
		return err
	}
	defer texture.Release()
	if d.staged == nil {
		var desc d3d11.D3D11_TEXTURE2D_DESC
		if err := check(texture.GetDesc(&desc)); err != nil {
			return err
		}
		if err := d.stage(int(desc.Width), int(desc.Height)); err != nil {
			return err
		}
	}
	d.context.CopyResource2D(d.staged, texture)
	var mapped dxgi.DXGI_MAPPED_RECT
	if err := check(d.surface.Map(&mapped, dxgi.DXGI_MAP_READ)); err != nil {
		return err
	}
	defer d.surface.Unmap()
	rows := d.raw.Rect.Dy()
	src := unsafe.Slice((*byte)(mapped.PBits), int(mapped.Pitch)*rows)
	for y := range rows {
		copy(d.raw.Pix[y*d.raw.Stride:(y+1)*d.raw.Stride], src[y*int(mapped.Pitch):])
	}
	swizzle.BGRA(d.raw.Pix)
	return nil
}
