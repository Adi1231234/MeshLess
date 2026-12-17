package sshd

import (
	"log"

	"golang.org/x/crypto/ssh"
)

// parseKeys reads the administrator keys as OpenSSH reads authorized_keys: a line that does not
// parse is logged and skipped, so one mistyped line does not lock out the others. The log names
// the line by its index in admin_keys, never by its text.
// Options on a line are ignored, so a security key's signature always has to show a touch.
func parseKeys(lines []string) map[string]bool {
	allowed := map[string]bool{}
	for i, line := range lines {
		key, _, _, _, err := ssh.ParseAuthorizedKey([]byte(line))
		if err != nil {
			log.Printf("ssh: admin_keys[%d] skipped: %v", i, err)
			continue
		}
		allowed[string(key.Marshal())] = true
	}
	return allowed
}
