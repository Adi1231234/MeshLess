package runs

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

// roleEnv makes this test program stand in for another one, as its words say:
//
//	pipe <dir> <id> <role...>   a pipe that starts the run id, prints its state and stays
//	start <flags> <role...>     starts another with these creation flags and ends
//	orphan <flags> <role...>    does the same once its input has ended
//	last                        runs ping, and stays until it is ended
//	rewrite                     tries to undo what it wrote to its output
const roleEnv = "RUNS_TEST_ROLE"

func TestMain(m *testing.M) {
	words := strings.Fields(os.Getenv(roleEnv))
	if len(words) == 0 {
		os.Exit(m.Run())
	}
	var err error
	switch words[0] {
	case "pipe":
		err = asPipe(words[1], words[2], words[3:])
	case "start":
		err = start(words[1], words[2:])
	case "orphan":
		_, _ = io.Copy(io.Discard, os.Stdin)
		err = start(words[1], words[2:])
	case "last":
		err = ping().Run()
	case "rewrite":
		err = rewrite(os.Stdout)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

// ping is a harmless program that stays far longer than any test.
func ping() *exec.Cmd { return exec.Command("ping", "-n", "600", "127.0.0.1") }

// as is this test program in a role.
func as(role string) *exec.Cmd {
	cmd := exec.Command(os.Args[0])
	cmd.Env = append(os.Environ(), roleEnv+"="+role)
	return cmd
}

func asPipe(dir, id string, role []string) error {
	r, err := Open(dir)
	if err != nil {
		return err
	}
	cmd := as(strings.Join(role, " "))
	if _, err := cmd.StdinPipe(); err != nil { // it ends with this program
		return err
	}
	if _, err := r.Detach(cmd, id); err != nil {
		return err
	}
	for {
		s, err := r.Wait(context.Background(), id, true)
		if err != nil {
			return err
		}
		if role[0] != "last" || hasPing(s) {
			_ = json.NewEncoder(os.Stdout).Encode(s)
			select {}
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func rewrite(out *os.File) error {
	if _, err := out.WriteString("written first, "); err != nil {
		return err
	}
	if out.Truncate(0) == nil {
		return errors.New("it could cut the file")
	}
	_, err := out.WriteAt([]byte("then this"), 0)
	return err
}

func start(flags string, role []string) error {
	n, err := strconv.ParseUint(flags, 0, 32)
	if err != nil {
		return err
	}
	cmd := as(strings.Join(role, " "))
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: uint32(n)}
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	return cmd.Start()
}

// pipe is another program with a registry on dir that started the run id there. It ends that
// program, and nothing else, once the command runs, and returns the state the run was in then.
func pipe(t *testing.T, dir, id, role string) (s State) {
	t.Helper()
	cmd := as("pipe " + dir + " " + id + " " + role)
	cmd.Stderr = os.Stderr
	out, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	err = json.NewDecoder(out).Decode(&s)
	_ = cmd.Process.Kill()
	_ = cmd.Wait()
	if err != nil {
		t.Fatal(err)
	}
	return s
}
