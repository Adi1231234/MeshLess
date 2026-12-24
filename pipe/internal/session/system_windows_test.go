package session

import (
	"bufio"
	"flag"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

// report is set in the run as SYSTEM: the address that takes its output.
var report = flag.String("report", "", "address to send this run's output to")

// systemTests is how many TestSystem tests there are: each must have run.
const systemTests = 3

// TestMain also makes this test program the screen helper that StartScreen starts.
func TestMain(m *testing.M) {
	if len(os.Args) == 2 && os.Args[1] == "screen-helper" {
		fmt.Println(whereIAm())
		_, _ = io.Copy(os.Stdout, os.Stdin)
		return
	}
	flag.Parse()
	if *report == "" {
		os.Exit(m.Run())
	}
	conn, err := net.Dial("tcp", *report)
	if err != nil {
		os.Exit(1)
	}
	out, in, err := os.Pipe()
	if err != nil {
		os.Exit(1)
	}
	os.Stdout = in
	go func() {
		m.Run()
		in.Close()
	}()
	_, _ = io.Copy(conn, out)
	conn.Close()
}

// whereIAm names the account and the session this process runs in.
func whereIAm() string {
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return err.Error()
	}
	var session uint32
	if err := windows.ProcessIdToSessionId(windows.GetCurrentProcessId(), &session); err != nil {
		return err.Error()
	}
	return fmt.Sprintf("%s in session %d", user.User.Sid, session)
}

// Only SYSTEM can reach another session, so the TestSystem tests run in this program started
// again as SYSTEM, by a task of Windows' scheduler. CI's own machine has a person signed in at
// its screen, and is thrown away after.
func TestAsSystem(t *testing.T) {
	if os.Getenv("GITHUB_ACTIONS") == "" {
		t.Skip("makes a scheduled task that runs as SYSTEM: only on CI")
	}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	const task = "MeshLess session test"
	schtasks := func(args ...string) {
		if out, err := exec.Command("schtasks", append(args, "/tn", task)...).CombinedOutput(); err != nil {
			t.Fatalf("schtasks %v: %v: %s", args, err, out)
		}
	}
	line := fmt.Sprintf(`"%s" -test.v -test.run ^TestSystem -report %s`, os.Args[0], l.Addr())
	schtasks("/create", "/f", "/ru", "SYSTEM", "/sc", "once", "/st", "00:00", "/tr", line)
	defer schtasks("/delete", "/f")
	schtasks("/run")
	_ = l.(*net.TCPListener).SetDeadline(time.Now().Add(time.Minute))
	conn, err := l.Accept()
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(time.Minute))
	var last string
	passed := 0
	for lines := bufio.NewScanner(conn); lines.Scan(); {
		last = lines.Text()
		t.Log(last)
		if strings.HasPrefix(last, "--- PASS") {
			passed++
		}
	}
	if last != "PASS" || passed != systemTests {
		t.Fatalf("%d of the %d tests passed as SYSTEM, the last line is %q", passed, systemTests, last)
	}
}
