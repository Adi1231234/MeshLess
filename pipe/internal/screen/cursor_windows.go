package screen

import (
	"image"
	"unsafe"

	"github.com/lxn/win"
)

var procGetCursorInfo = user32.NewProc("GetCursorInfo") // lxn/win does not wrap it

type cursorInfo struct {
	size, flags uint32
	handle      win.HCURSOR
	at          win.POINT
}

const cursorShowing = 1

// pointerWatch sends the PC's pointer again only when Windows shows another one: it compares
// the pointer's handle with each frame, as TigerVNC's Windows server does.
type pointerWatch struct {
	sent  win.HCURSOR // 0 while the pointer is hidden
	known bool
}

// changed returns the pointer's shape when it differs from the one sent, or when again is set
// (a whole screen or another desktop is being sent); otherwise nil.
func (p *pointerWatch) changed(again bool) *cursor {
	h := currentPointer()
	if p.known && !again && h == p.sent {
		return nil
	}
	c, ok := pointerShape(h)
	if !ok {
		return nil // e.g. the pointer was destroyed meanwhile: the next frame reads it again
	}
	p.sent, p.known = h, true
	return &c
}

// currentPointer is the pointer showing on this thread's desktop, or 0 when it is hidden (as
// on a PC with no mouse, or while touch is used).
func currentPointer() win.HCURSOR {
	info, ok := readCursorInfo()
	if !ok || info.flags&cursorShowing == 0 {
		return 0
	}
	return info.handle
}

// pointerAt is where the pointer is on the virtual desktop, whether it shows or not.
func pointerAt() (image.Point, bool) {
	info, ok := readCursorInfo()
	return image.Pt(int(info.at.X), int(info.at.Y)), ok
}

func readCursorInfo() (cursorInfo, bool) {
	info := cursorInfo{size: uint32(unsafe.Sizeof(cursorInfo{}))}
	ok, _, _ := procGetCursorInfo.Call(uintptr(unsafe.Pointer(&info)))
	return info, ok != 0
}

// pointerShape reads a pointer's bitmaps. Windows loads each pointer at the size it draws it
// for the screen's DPI and the user's pointer size, so the bitmaps are sent as they are.
func pointerShape(h win.HCURSOR) (cursor, bool) {
	var icon win.ICONINFO
	if h == 0 {
		return hiddenCursor, true
	}
	if !win.GetIconInfo(win.HICON(h), &icon) {
		return cursor{}, false
	}
	defer win.DeleteObject(win.HGDIOBJ(icon.HbmMask))
	if icon.HbmColor != 0 {
		defer win.DeleteObject(win.HGDIOBJ(icon.HbmColor))
	}
	var mask win.BITMAP
	win.GetObject(win.HGDIOBJ(icon.HbmMask), unsafe.Sizeof(mask), unsafe.Pointer(&mask))
	width, height := int(mask.BmWidth), int(mask.BmHeight)
	if icon.HbmColor == 0 {
		height /= 2 // a monochrome cursor's mask is its AND mask above its XOR mask
	}
	if width == 0 || height == 0 {
		return cursor{}, false
	}
	and := bitmapBGRA(icon.HbmMask, width, int(mask.BmHeight))
	colour := and[width*height*4:]
	if icon.HbmColor != 0 {
		colour = bitmapBGRA(icon.HbmColor, width, height)
	}
	hot := image.Pt(int(icon.XHotspot), int(icon.YHotspot))
	return cursor{img: fromMasks(width, height, colour, and), hot: hot}, true
}

// bitmapBGRA reads a bitmap as 32-bit top-down BGRA rows; a monochrome one becomes black and
// white.
func bitmapBGRA(b win.HBITMAP, width, height int) []byte {
	info := win.BITMAPINFO{BmiHeader: win.BITMAPINFOHEADER{
		BiSize:  uint32(unsafe.Sizeof(win.BITMAPINFOHEADER{})),
		BiWidth: int32(width), BiHeight: -int32(height), BiPlanes: 1, BiBitCount: 32,
		BiCompression: win.BI_RGB,
	}}
	pix := make([]byte, width*height*4)
	dc := win.GetDC(0)
	defer win.ReleaseDC(0, dc)
	win.GetDIBits(dc, b, 0, uint32(height), &pix[0], &info, win.DIB_RGB_COLORS)
	return pix
}
