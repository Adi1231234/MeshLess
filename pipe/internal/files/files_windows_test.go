package files

import (
	"os"
	"testing"
)

// TestDrivePaths: every folder asyncssh's makedirs stats on its way down from "/" is a folder,
// and paths name their drive: "/C:/Windows".
func TestDrivePaths(t *testing.T) {
	c, _ := connect(t)
	defer c.Close()
	drive := "/" + os.Getenv("SystemDrive") // "/C:"
	for _, p := range []string{"/", drive, drive + "/Windows"} {
		info, err := c.Stat(p)
		if err != nil {
			t.Fatal(err)
		}
		if !info.IsDir() {
			t.Fatalf("%s is not a folder", p)
		}
	}
}
