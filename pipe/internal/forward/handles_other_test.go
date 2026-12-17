//go:build !windows

package forward

// handleCount: only Windows counts handles here.
func handleCount() int { return 0 }
