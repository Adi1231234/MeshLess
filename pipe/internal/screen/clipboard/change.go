package clipboard

// Change is the PC's clipboard text after it changed: "" when it holds no text, or more than
// MaxText. A quiet change is known but not announced to the viewer: the text the helper itself
// set (so the viewer's own paste is never sent back to it), and the text the clipboard already
// held when the viewer came (so opening a screen never overwrites the viewer's clipboard).
type Change struct {
	Text  string
	Quiet bool
}

// Desktop is how the watcher stays with the person's desktop; the screen helper follows the
// desktops itself (the sign-in and UAC screens too) and lends the watcher that knowledge.
type Desktop struct {
	Attach  func() error // puts the calling thread on the person's desktop
	Showing func() bool  // whether that desktop is the one showing, not the secure one
}
