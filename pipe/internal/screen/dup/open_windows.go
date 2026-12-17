package dup

import (
	"fmt"
	"image"
	"unsafe"

	d3d "github.com/kirides/go-d3d"
	"github.com/kirides/go-d3d/d3d11"
	"github.com/kirides/go-d3d/dxgi"
)

// Duplicator duplicates one monitor of the desktop its thread was attached to when it was
// opened. Windows ends a duplication when that desktop is switched or the display mode changes;
// Next then fails and the caller opens a new one.
type Duplicator struct {
	device   *d3d11.ID3D11Device
	context  *d3d11.ID3D11DeviceContext
	output   *dxgi.IDXGIOutputDuplication
	rotation uint32                 // a DXGI_MODE_ROTATION (rotate.go)
	staged   *d3d11.ID3D11Texture2D // a copy of the desktop the CPU can read, made on first use
	surface  *dxgi.IDXGISurface
	raw      *image.RGBA // the monitor's picture as Windows keeps it
	img      *image.RGBA // and as the monitor shows it
	moves    []dxgi.DXGI_OUTDUPL_MOVE_RECT
	release  []func() // undoes what was made, in reverse order
}

// Open starts duplicating the monitor at rect on the virtual desktop.
func Open(rect image.Rectangle) (*Duplicator, error) {
	device, context, err := d3d11.NewD3D11Device()
	if device == nil {
		return nil, fmt.Errorf("no Direct3D device: %w", err)
	}
	d := &Duplicator{device: device, context: context}
	d.release = []func(){func() { device.Release() }, func() { context.Release() }}
	if err := d.open(rect); err != nil {
		d.Close()
		return nil, err
	}
	return d, nil
}

func (d *Duplicator) open(rect image.Rectangle) error {
	var gpu *dxgi.IDXGIDevice1
	if err := check(d.device.QueryInterface(dxgi.IID_IDXGIDevice1, &gpu)); err != nil {
		return err
	}
	defer gpu.Release()
	var parent unsafe.Pointer
	if err := check(gpu.GetParent(dxgi.IID_IDXGIAdapter1, &parent)); err != nil {
		return err
	}
	adapter := (*dxgi.IDXGIAdapter1)(parent)
	defer adapter.Release()
	output, err := outputAt(adapter, rect)
	if err != nil {
		return err
	}
	defer output.Release()
	// The desktop's own format, which Windows' documentation says the list should always hold.
	formats := []dxgi.DXGI_FORMAT{dxgi.DXGI_FORMAT_B8G8R8A8_UNORM}
	if err := check(output.DuplicateOutput1(gpu, 0, formats, &d.output)); err != nil {
		return fmt.Errorf("duplicate: %w", err)
	}
	d.release = append(d.release, func() { d.output.Release() })
	var desc dxgi.DXGI_OUTDUPL_DESC
	if err := check(d.output.GetDesc(&desc)); err != nil {
		return err
	}
	d.rotation = desc.Rotation // the duplicated picture is never rotated
	return nil
}

// outputAt is the adapter's output showing rect of the virtual desktop.
func outputAt(adapter *dxgi.IDXGIAdapter1, rect image.Rectangle) (*dxgi.IDXGIOutput5, error) {
	for i := uint32(0); ; i++ {
		var output *dxgi.IDXGIOutput
		if check(int32(adapter.EnumOutputs(i, &output))) != nil {
			return nil, fmt.Errorf("the monitor at %v is not on the first graphics adapter", rect)
		}
		var output5 *dxgi.IDXGIOutput5
		err := check(output.QueryInterface(dxgi.IID_IDXGIOutput5, &output5))
		output.Release()
		if err != nil {
			return nil, err
		}
		var desc dxgi.DXGI_OUTPUT_DESC
		ok := check(output5.GetDesc(&desc)) == nil && desc.AttachedToDesktop != 0
		at := desc.DesktopCoordinates
		if ok && image.Rect(int(at.Left), int(at.Top), int(at.Right), int(at.Bottom)) == rect {
			return output5, nil
		}
		output5.Release()
	}
}

// stage makes the texture the desktop is copied into for the CPU to read, of the size Windows
// gives the duplicated picture in.
func (d *Duplicator) stage(width, height int) error {
	desc := d3d11.D3D11_TEXTURE2D_DESC{Width: uint32(width), Height: uint32(height), MipLevels: 1,
		ArraySize: 1, Format: uint32(dxgi.DXGI_FORMAT_B8G8R8A8_UNORM),
		SampleDesc: dxgi.DXGI_SAMPLE_DESC{Count: 1}, Usage: d3d11.D3D11_USAGE_STAGING,
		CPUAccessFlags: d3d11.D3D11_CPU_ACCESS_READ}
	if err := check(d.device.CreateTexture2D(&desc, &d.staged)); err != nil {
		return err
	}
	d.release = append(d.release, func() { d.staged.Release() })
	if err := check(d.staged.QueryInterface(dxgi.IID_IDXGISurface, &d.surface)); err != nil {
		return err
	}
	d.release = append(d.release, func() { d.surface.Release() })
	d.raw, d.img = image.NewRGBA(image.Rect(0, 0, width, height)), nil
	if d.rotation >= rotate90 {
		d.img = image.NewRGBA(image.Rectangle{Max: rotated(width, height, d.rotation)})
	}
	return nil
}

// Close releases everything Open made.
func (d *Duplicator) Close() {
	for i := len(d.release) - 1; i >= 0; i-- {
		d.release[i]()
	}
	d.release = nil
}

func check(hr int32) error {
	if r := d3d.HRESULT(hr); r.Failed() {
		return r
	}
	return nil
}
