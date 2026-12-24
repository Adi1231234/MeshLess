package control

import (
	"context"
	"encoding/json"
	"slices"
	"time"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/mem"
	"github.com/shirou/gopsutil/v4/net"
)

// details is the PC details panel. A part Windows would not tell is left empty.
type details struct {
	Computer string    `json:"computer"`
	Machine  string    `json:"machine"` // Windows' MachineGuid, lower case
	Windows  string    `json:"windows"` // product name and build
	Uptime   uint64    `json:"uptimeSeconds"`
	User     string    `json:"user"` // DOMAIN\name at the screen, "" when no one is
	CPU      cpuInfo   `json:"cpu"`
	Memory   memory    `json:"memory"`
	Disks    []drive   `json:"disks"`
	Network  []adapter `json:"network"`
}

type cpuInfo struct {
	Model   string  `json:"model"`
	Cores   int     `json:"cores"`   // logical processors
	Percent float64 `json:"percent"` // busy over half a second
}

type memory struct {
	Total     uint64 `json:"total"` // bytes
	Available uint64 `json:"available"`
}

type drive struct {
	Path  string `json:"path"` // e.g. "C:"
	Type  string `json:"type"` // e.g. "NTFS"
	Total uint64 `json:"total"`
	Free  uint64 `json:"free"`
}

type adapter struct {
	Name      string   `json:"name"`
	MAC       string   `json:"mac"`
	Addresses []string `json:"addresses"` // CIDR, IPv4 and IPv6
}

func info(context.Context, json.RawMessage) (any, error) {
	var d details
	if h, err := host.Info(); err == nil {
		d.Computer, d.Uptime = h.Hostname, h.Uptime
		d.Machine = h.HostID
		d.Windows = h.Platform + " " + h.PlatformVersion
	}
	d.User, _ = signedIn()
	if c, err := cpu.Info(); err == nil && len(c) > 0 {
		d.CPU.Model = c[0].ModelName
	}
	d.CPU.Cores, _ = cpu.Counts(true)
	if p, err := cpu.Percent(500*time.Millisecond, false); err == nil && len(p) == 1 {
		d.CPU.Percent = p[0]
	}
	if m, err := mem.VirtualMemory(); err == nil {
		d.Memory = memory{Total: m.Total, Available: m.Available}
	}
	d.Disks = drives()
	d.Network = adapters()
	return d, nil
}

func drives() []drive {
	parts, _ := disk.Partitions(false)
	out := []drive{}
	for _, p := range parts {
		if u, err := disk.Usage(p.Mountpoint); err == nil { // an empty card reader has none
			out = append(out, drive{Path: p.Mountpoint, Type: p.Fstype, Total: u.Total, Free: u.Free})
		}
	}
	return out
}

// adapters are the ones that are up and have an address, without loopback.
func adapters() []adapter {
	all, _ := net.Interfaces()
	out := []adapter{}
	for _, i := range all {
		if !slices.Contains(i.Flags, "up") || slices.Contains(i.Flags, "loopback") || len(i.Addrs) == 0 {
			continue
		}
		a := adapter{Name: i.Name, MAC: i.HardwareAddr, Addresses: []string{}}
		for _, addr := range i.Addrs {
			a.Addresses = append(a.Addresses, addr.Addr)
		}
		out = append(out, a)
	}
	return out
}
