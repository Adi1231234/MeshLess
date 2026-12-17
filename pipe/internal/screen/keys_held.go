package screen

// heldKey is the key a virtual-key code that is down was pressed as. The extended flag is
// part of how Windows names a key (right Ctrl, the Windows keys), so a key is let go of the
// way it was pressed.
func heldKey(vk uint16) key {
	for _, k := range specialKeys {
		if k.vk == vk && k.extended {
			return k
		}
	}
	return key{vk: vk}
}
