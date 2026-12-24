package runs

import (
	"slices"
	"testing"
)

func TestSurvivors(t *testing.T) {
	const command, other = 10, 20 // ids
	type list = []process
	one := func(pid uint32, born int64, parent uint32) process {
		return process{member: member{pid, born}, Parent: parent}
	}
	for name, c := range map[string]struct {
		running list
		want    []uint32
	}{
		"still runs":                              {list{one(command, 100, 1)}, []uint32{command}},
		"nothing left":                            {list{one(other, 50, 1)}, nil},
		"id given to another program":             {list{one(command, 300, 1)}, nil},
		"started by it, and it ended":             {list{one(other, 200, command)}, []uint32{other}},
		"a chain":                                 {list{one(31, 300, 30), one(30, 200, command)}, []uint32{30, 31}},
		"parent's id was another's before":        {list{one(other, 50, command)}, nil},
		"started by the id's new owner":           {list{one(command, 300, 1), one(other, 400, command)}, nil},
		"started before the id had its new owner": {list{one(command, 300, 1), one(other, 200, command)}, []uint32{other}},
	} {
		all := map[uint32]process{}
		for _, p := range c.running {
			all[p.Pid] = p
		}
		var got []uint32
		for _, m := range survivors(map[member]bool{{command, 100}: true}, all) {
			got = append(got, m.Pid)
		}
		if slices.Sort(got); !slices.Equal(got, c.want) {
			t.Errorf("%s: %v, want %v", name, got, c.want)
		}
	}
}

// Told apart by its time of creation when it is opened, too: it may have got the id just then.
func TestAProgramWithAReusedIDIsNotTakenIn(t *testing.T) {
	r := open(t, t.TempDir())
	cmd := ping()
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer cmd.Wait()
	defer cmd.Process.Kill()
	all, err := processes()
	if err != nil {
		t.Fatal(err)
	}
	m := all[uint32(cmd.Process.Pid)].member
	m.Born-- // the program that had the id before
	run := &Run{reg: r}
	if err := run.join(m, false); err != errGone || len(run.jobs) != 0 {
		t.Errorf("joined: %v", err)
	}
}
