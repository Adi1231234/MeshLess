package screen

import "testing"

// Words as noVNC sends them: for a character in its keysymdef table, the legacy keysym, not the
// Unicode one (keysyms.lookup in noVNC's core/input/keysymdef.js).
func TestLegacyKeysymsTypeTheirCharacters(t *testing.T) {
	words := []struct {
		want    string
		keysyms []uint32
	}{
		{"Привет", []uint32{0x6f0, 0x6d2, 0x6c9, 0x6d7, 0x6c5, 0x6d4}},
		{"Ελλάδα", []uint32{0x7c5, 0x7eb, 0x7eb, 0x7b1, 0x7e4, 0x7e1}},
		{"مرحبا", []uint32{0x5e5, 0x5d1, 0x5cd, 0x5c8, 0x5c7}},
		{"שלום", []uint32{0xcf9, 0xcec, 0xce5, 0xced}},
		{"€", []uint32{0x20ac}}, // EuroSign: a legacy keysym outside the alphabets
	}
	for _, w := range words {
		var typed []rune
		for _, keysym := range w.keysyms {
			k, ok := keyFor(keysym, false)
			if !ok || k.char == 0 {
				t.Fatalf("%s: keysym %#x gave %+v, %v", w.want, keysym, k, ok)
			}
			typed = append(typed, k.char)
		}
		if string(typed) != w.want {
			t.Errorf("typed %q, want %q", string(typed), w.want)
		}
	}
}

func TestKeysymsTableIsWhole(t *testing.T) {
	if n := len(legacyKeysyms); n < 600 {
		t.Errorf("keysyms.txt has %d keysyms; noVNC's table has about 650", n)
	}
	if r := legacyKeysyms[0x6c1]; r != 'а' {
		t.Errorf("Cyrillic_a: got %q", r)
	}
}
