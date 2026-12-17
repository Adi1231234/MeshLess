//go:build ignore

// gen_keysyms writes keysyms.txt, the legacy X11 keysyms the viewer can send and the character
// each stands for, from the very table noVNC picks them with (core/input/keysymdef.js, made from
// X11's keysymdef.h), at the version the site pins: the import map in site/index.html is the one
// place that version is written. Run by `go generate` in this folder; CI checks the result is current.
package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const site = "../../../../site/index.html"

// The site's import map, one JSON object: `"novnc/"` is where every noVNC module is loaded from.
var importMap = regexp.MustCompile(`(?s)<script type="importmap">(.*?)</script>`)

// "    0x0430: 0x06c1, // XK_Cyrillic_a": a code point, then the keysym noVNC sends for it.
var entry = regexp.MustCompile(`(?m)^\s*0x([0-9a-f]+): 0x([0-9a-f]+),`)

// keysymdefURL is noVNC's keysymdef.js at the version the site loads.
func keysymdefURL() string {
	page, err := os.ReadFile(site)
	if err != nil {
		log.Fatal(err)
	}
	m := importMap.FindSubmatch(page)
	if m == nil {
		log.Fatalf("%s has no import map", site)
	}
	var imports struct{ Imports map[string]string }
	if err := json.Unmarshal(m[1], &imports); err != nil || imports.Imports["novnc/"] == "" {
		log.Fatalf("%s: no \"novnc/\" in its import map (%v)", site, err)
	}
	return imports.Imports["novnc/"] + "core/input/keysymdef.js"
}

func main() {
	source := keysymdefURL()
	reply, err := http.Get(source)
	if err != nil {
		log.Fatal(err)
	}
	defer reply.Body.Close()
	table, err := io.ReadAll(reply.Body)
	if err != nil || reply.StatusCode != http.StatusOK {
		log.Fatalf("%s: %v %s", source, err, reply.Status)
	}
	var pairs []string
	for _, m := range entry.FindAllStringSubmatch(string(table), -1) {
		keysym, _ := strconv.ParseUint(m[2], 16, 32)
		// Two entries of keysymdef.h sit in the Unicode keysym range under the wrong character
		// (XK_Ocaron, XK_approxeq); there the X11 rule, keysym = 0x01000000 + code point, holds.
		if keysym >= 0x01000000 {
			continue
		}
		pairs = append(pairs, fmt.Sprintf("%04x=%s", keysym, m[1]))
	}
	slices.Sort(pairs)
	var out strings.Builder
	fmt.Fprintf(&out, "# keysym=code point, from %s by gen_keysyms.go. Do not edit.\n", source)
	for len(pairs) > 0 {
		n := min(10, len(pairs))
		out.WriteString(strings.Join(pairs[:n], " ") + "\n")
		pairs = pairs[n:]
	}
	if err := os.WriteFile("keysyms.txt", []byte(out.String()), 0o644); err != nil {
		log.Fatal(err)
	}
}
