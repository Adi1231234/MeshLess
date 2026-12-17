package show

import "strings"

// titleRunes is the most of a command a window title shows; a longer one ends in "...".
const titleRunes = 100

// windowTitle is the title of the window showing text: its words on one line, cut short.
func windowTitle(text string) string {
	words := []rune(strings.Join(strings.Fields(text), " "))
	if len(words) > titleRunes {
		words = append(words[:titleRunes-3], []rune("...")...)
	}
	return "MeshLess: " + string(words)
}
