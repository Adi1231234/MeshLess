package sshd

import (
	"fmt"
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/event"
)

func TestACommandIsReportedWithoutItsText(t *testing.T) {
	reports := make(chan string, 9)
	client := connectReporting(t, func(name string, d event.Detail) {
		if took, ok := d["seconds"].(float64); !ok || took < 0 || took > 60 {
			t.Errorf("seconds %v", d["seconds"])
		}
		delete(d, "seconds")
		reports <- fmt.Sprint(name, d)
	})
	session, err := client.NewSession()
	if err != nil {
		t.Fatal(err)
	}
	if session.Run("echo hunter2& exit 3") == nil {
		t.Fatal("exit code 3 is no error")
	}
	select {
	case got := <-reports:
		if got != "command-runmap[exit:3]" {
			t.Fatalf("reported %s", got)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("nothing was reported")
	}
}
