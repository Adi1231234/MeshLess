package screen

import "time"

// pasteWait bounds how long input waits for text the viewer announced.
const pasteWait = 2 * time.Second

// pasteGate holds the viewer's input from the moment the viewer announces new clipboard text
// (Notify) until that text is on the PC's clipboard. The site announces it and presses Ctrl+V at
// once, but the text itself comes only when the helper asks for it, a round trip later: without
// the wait the PC would paste what its clipboard held before. If the text never comes, the
// input goes on after pasteWait.
type pasteGate struct {
	awaited int // announced texts not yet come
	held    []message
	timer   *time.Timer
}

// announced shuts the gate until the text announced now has come.
func (g *pasteGate) announced() {
	g.awaited++
	if g.timer == nil {
		g.timer = time.NewTimer(pasteWait)
	}
}

func (g *pasteGate) shut() bool { return g.awaited > 0 }

func (g *pasteGate) hold(m message) { g.held = append(g.held, m) }

// arrived counts a text that came, and reports whether the gate opened with it.
func (g *pasteGate) arrived() bool {
	if g.awaited == 0 {
		return false // not announced: the original ClientCutText
	}
	g.awaited--
	return g.awaited == 0
}

// expired fires when the wait ran out; never while the gate is open.
func (g *pasteGate) expired() <-chan time.Time {
	if g.timer == nil {
		return nil
	}
	return g.timer.C
}

// open opens the gate and returns the input it held, in the order it came.
func (g *pasteGate) open() []message {
	if g.timer != nil {
		g.timer.Stop()
		g.timer = nil
	}
	held := g.held
	g.awaited, g.held = 0, nil
	return held
}
