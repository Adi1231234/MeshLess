package screen

import (
	_ "embed"
	"strconv"
	"strings"
)

//go:generate go run gen_keysyms.go

// keysymsTable lists the legacy keysyms (Cyrillic 0x06xx, Greek 0x07xx, Arabic 0x05xx, Hebrew
// 0x0cxx, ...) with the character each stands for. noVNC sends one of these, not a Unicode
// keysym, for every character in its table, so they are read back from the same table.
//
//go:embed keysyms.txt
var keysymsTable string

var legacyKeysyms = parseKeysyms(keysymsTable)

// parseKeysyms reads "keysym=code point" pairs in hexadecimal, separated by spaces or lines.
func parseKeysyms(table string) map[uint32]rune {
	runes := map[uint32]rune{}
	for _, line := range strings.Split(table, "\n") {
		if strings.HasPrefix(line, "#") {
			continue
		}
		for _, pair := range strings.Fields(line) {
			keysym, char, _ := strings.Cut(pair, "=")
			k, errK := strconv.ParseUint(keysym, 16, 32)
			r, errR := strconv.ParseUint(char, 16, 32)
			if errK != nil || errR != nil {
				panic("keysyms.txt: bad pair " + pair) // the file is embedded: a test catches it
			}
			runes[uint32(k)] = rune(r)
		}
	}
	return runes
}
