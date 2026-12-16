package sshd

import (
	"bytes"
	"errors"
	"strings"
	"testing"

	"golang.org/x/crypto/ssh"
)

// Only SYSTEM may take the signed-in user's token, so under a test the command must not run at
// all, rather than quietly run as the test's own account.
func TestAsUserNeverFallsBackToTheServiceAccount(t *testing.T) {
	session, _ := connect(t).NewSession()
	if err := session.Setenv(asUserEnv, "user"); err != nil {
		t.Fatal(err)
	}
	var out, errOut bytes.Buffer
	session.Stdout, session.Stderr = &out, &errOut
	err := session.Run("echo ran")
	var exitErr *ssh.ExitError
	if !errors.As(err, &exitErr) || exitErr.ExitStatus() != 127 || out.Len() != 0 {
		t.Fatalf("want exit 127 and no output, got %v, %q", err, out.String())
	}
	if !strings.Contains(errOut.String(), "signed-in user") {
		t.Fatalf("stderr %q", errOut.String())
	}
}
