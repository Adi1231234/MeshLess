package svc

import (
	"fmt"
	"os"
	"strings"
	"unicode/utf16"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc/mgr"
)

// Configure gives the service Windows already has this program's registration, in place: an
// update replaces only the program (install/swap.ps1) and keeps the service, so this is how a
// change to the service's settings reaches a PC that has it. kardianos/service can only create
// a service, so this applies the same registration with x/sys's service manager. The command
// line names this program at the path it runs from; the account is left as it is.
func Configure(configPath string) error {
	r := registration(configPath)
	o, err := windowsOptions(r.Option)
	if err != nil {
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	m, err := mgr.Connect()
	if err != nil {
		return err
	}
	defer m.Disconnect()
	s, err := m.OpenService(r.Name)
	if err != nil {
		return fmt.Errorf("open the %s service: %w", r.Name, err)
	}
	defer s.Close()
	c, err := s.Config()
	if err != nil {
		return err
	}
	c.BinaryPathName = commandLine(exe, r.Arguments)
	c.DisplayName, c.Description = r.DisplayName, r.Description
	c.StartType, c.DelayedAutoStart = o.startType, o.delayed
	c.ServiceStartName, c.Dependencies = "", nil // "" and nil leave them as they are
	if err := s.UpdateConfig(c); err != nil {
		return fmt.Errorf("update the %s service: %w", r.Name, err)
	}
	if err := setDependencies(s, r.Dependencies); err != nil {
		return fmt.Errorf("set the %s service's dependencies: %w", r.Name, err)
	}
	if o.recovery == nil {
		return s.ResetRecoveryActions()
	}
	return s.SetRecoveryActions(o.recovery, o.resetPeriod)
}

// commandLine is the service's command line as mgr.CreateService writes it.
func commandLine(exe string, args []string) string {
	line := windows.EscapeArg(exe)
	for _, a := range args {
		line += " " + windows.EscapeArg(a)
	}
	return line
}

// setDependencies sets the services this one needs, none included: mgr's UpdateConfig takes an
// empty list as "leave them as they are". Windows reads a list of names, each ended by a NUL,
// and an empty one after the last.
func setDependencies(s *mgr.Service, names []string) error {
	block := utf16.Encode([]rune(strings.Join(names, "\x00") + "\x00\x00"))
	return windows.ChangeServiceConfig(s.Handle, windows.SERVICE_NO_CHANGE, windows.SERVICE_NO_CHANGE,
		windows.SERVICE_NO_CHANGE, nil, nil, nil, &block[0], nil, nil, nil)
}
