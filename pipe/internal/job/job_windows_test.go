package job

import (
	"bufio"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

// ownerEnv makes this test program stand in for the pipe: it starts a command in a job, prints
// the command's process id and stays.
const ownerEnv = "JOB_TEST_OWNER"

func TestMain(m *testing.M) {
	if os.Getenv(ownerEnv) == "" {
		os.Exit(m.Run())
	}
	cmd := long()
	if _, err := Start(cmd); err != nil {
		fmt.Println(err)
		os.Exit(1)
	}
	fmt.Println(cmd.Process.Pid)
	_ = cmd.Wait()
}

// long is a command that would run for a minute.
func long() *exec.Cmd { return exec.Command("ping", "-n", "60", "127.0.0.1") }

// ends tells whether the process ends within the given time.
func ends(t *testing.T, pid int, within time.Duration) bool {
	h, err := windows.OpenProcess(windows.SYNCHRONIZE, false, uint32(pid))
	if err != nil {
		return true // no such process any more
	}
	defer windows.CloseHandle(h)
	got, err := windows.WaitForSingleObject(h, uint32(within.Milliseconds()))
	if err != nil {
		t.Fatal(err)
	}
	return got == windows.WAIT_OBJECT_0
}

// The pipe can die, or be ended by an update, with commands running: none may stay behind.
func TestACommandEndsWithThePipeThatStartedIt(t *testing.T) {
	owner := exec.Command(os.Args[0])
	owner.Env = append(os.Environ(), ownerEnv+"=1")
	out, err := owner.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := owner.Start(); err != nil {
		t.Fatal(err)
	}
	line, _ := bufio.NewReader(out).ReadString('\n')
	pid, err := strconv.Atoi(strings.TrimSpace(line))
	if err != nil {
		t.Fatalf("no process id: %q", line)
	}
	if ends(t, pid, 300*time.Millisecond) {
		t.Fatal("the command did not stay while its pipe ran")
	}
	_ = owner.Process.Kill()
	_ = owner.Wait()
	if !ends(t, pid, 10*time.Second) {
		t.Fatal("the command outlived the pipe that started it")
	}
}

// Kill can come just after the command ended by itself (the channel closes then too): what the
// command left running was let go already, and the job's handle may be another's by now.
func TestTheFirstOfReleaseAndKillDecides(t *testing.T) {
	cmd := long()
	j, err := Start(cmd)
	if err != nil {
		t.Fatal(err)
	}
	j.Release()
	j.Kill()
	if ends(t, cmd.Process.Pid, 500*time.Millisecond) {
		t.Error("ended after it was let go")
	}
	_ = cmd.Process.Kill()
	_ = cmd.Wait()
}
