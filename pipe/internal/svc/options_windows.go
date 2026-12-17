package svc

import (
	"fmt"
	"time"

	"github.com/kardianos/service"
	"golang.org/x/sys/windows/svc/mgr"
)

// windowsSettings are registration's kardianos options as Windows' service manager takes them.
type windowsSettings struct {
	startType   uint32
	delayed     bool
	recovery    []mgr.RecoveryAction // nil: none
	resetPeriod uint32               // seconds
}

var startTypes = map[any]uint32{
	service.ServiceStartAutomatic: mgr.StartAutomatic,
	service.ServiceStartManual:    mgr.StartManual,
	service.ServiceStartDisabled:  mgr.StartDisabled,
}

var failureActions = map[any]int{
	service.OnFailureRestart:  mgr.ServiceRestart,
	service.OnFailureReboot:   mgr.ComputerReboot,
	service.OnFailureNoAction: mgr.NoAction,
}

// windowsOptions translates the options as kardianos/service does when it creates the service,
// with its defaults for the ones not given. An option or value it does not know is an error, so
// no setting is made on a first install but left out of an update.
func windowsOptions(options service.KeyValue) (windowsSettings, error) {
	w := windowsSettings{startType: mgr.StartAutomatic, resetPeriod: 10}
	delay, action, known := time.Second, -1, true
	for key, value := range options {
		switch key {
		case "StartType":
			w.startType, known = startTypes[value]
		case "DelayedAutoStart":
			w.delayed, known = value.(bool)
		case "OnFailure":
			action, known = failureActions[value]
		case "OnFailureDelayDuration":
			text, _ := value.(string)
			d, err := time.ParseDuration(text)
			delay, known = d, err == nil
		case "OnFailureResetPeriod":
			var seconds int
			seconds, known = value.(int)
			w.resetPeriod = uint32(seconds)
		default:
			known = false
		}
		if !known {
			return w, fmt.Errorf("svc: the service option %s=%v is not one an update can apply", key, value)
		}
	}
	if action >= 0 {
		w.recovery = []mgr.RecoveryAction{{Type: action, Delay: delay}}
	}
	return w, nil
}
