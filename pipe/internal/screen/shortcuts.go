package screen

// The Windows virtual keys a shortcut is made with.
const (
	vkLWin, vkRWin         = 0x5b, 0x5c
	vkLControl, vkRControl = 0xa2, 0xa3
	vkLAlt, vkRAlt         = 0xa4, 0xa5
	vkDelete, vkL          = 0x2e, 'L'
)

// modifiers are the keys the viewer holds down now, by virtual key.
type modifiers map[uint16]bool

func (m modifiers) ctrl() bool { return m[vkLControl] || m[vkRControl] }
func (m modifiers) alt() bool  { return m[vkLAlt] || m[vkRAlt] }
func (m modifiers) win() bool  { return m[vkLWin] || m[vkRWin] }

// shortcut tells whether a letter now makes a shortcut (Ctrl+C, Win+R) rather than text.
func (m modifiers) shortcut() bool { return m.ctrl() || m.alt() || m.win() }

// A system shortcut is one Windows acts on only when it comes from a real keyboard, never from
// SendInput, so the helper carries it out with the call that does the same thing.
type systemShortcut int

const (
	noSystemShortcut systemShortcut = iota
	secureAttention                 // Ctrl+Alt+Del: the service sends it (see internal/session)
	lockWorkstation                 // Win+L: LockWorkStation
)

// systemShortcutFor is the system shortcut that pressing the virtual key vk with held makes, if
// any. Both the keysym and the scan code path come here with the key's virtual key.
func systemShortcutFor(vk uint16, held modifiers) systemShortcut {
	switch {
	case vk == vkDelete && held.ctrl() && held.alt():
		return secureAttention
	case vk == vkL && held.win():
		return lockWorkstation
	}
	return noSystemShortcut
}
