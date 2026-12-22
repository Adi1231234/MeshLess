// Package event names what the pipe reports of itself to the hub's event log, as
// docs/protocol.md lists it. A report never holds a command's text or output, a file's contents
// or anything else that may be a secret.
package event

// Report takes one event of a session. It never waits, so it may be called while serving data.
type Report func(name string, detail Detail)

// Detail is an event's detail, at most 2,000 characters as JSON.
type Detail map[string]any

const (
	CommandRun   = "command-run"   // exit, seconds, as_user
	ShellOpened  = "shell-opened"  // no detail
	ScreenOpened = "screen-opened" // no detail
	FileReceived = "file-received" // path, size, cut
	FileSent     = "file-sent"     // path, size, cut
	FilesMore    = "files-more"    // files, size
	Power        = "power"         // action
)
