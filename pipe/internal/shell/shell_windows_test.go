package shell

import (
	"bytes"
	"io"
	"testing"
	"time"
)

// TestPowerShell types a command into a real pseudo console and reads its answer.
func TestPowerShell(t *testing.T) {
	sh, err := Start()
	if err != nil {
		t.Fatal(err)
	}
	ended := make(chan []byte, 1)
	go func() { out, _ := io.ReadAll(sh); ended <- out }()
	_, _ = sh.Write([]byte(`1{"columns":100,"rows":30}`))
	if _, err := sh.Write([]byte("0Write-Output ('mesh'+'less'); exit 7\r")); err != nil {
		t.Fatal(err)
	}
	select {
	case out := <-ended: // PowerShell ended by itself, so the console closed
		if !bytes.Contains(out, []byte("meshless")) {
			t.Fatalf("output %q", out)
		}
	case <-time.After(60 * time.Second):
		sh.Close()
		t.Fatal("PowerShell did not end")
	}
	_ = sh.Close()
}

// TestCloseEndsIt closes the channel while PowerShell waits for input.
func TestCloseEndsIt(t *testing.T) {
	sh, err := Start()
	if err != nil {
		t.Fatal(err)
	}
	ended := make(chan struct{})
	go func() { _, _ = io.Copy(io.Discard, sh); close(ended) }()
	_ = sh.Close()
	select {
	case <-ended:
	case <-time.After(30 * time.Second):
		t.Fatal("the console stayed open")
	}
}
