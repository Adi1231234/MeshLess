// Package netchange tells when Windows changes this PC's network: an interface came up or went
// down, or got, lost or finished checking an address. Windows tells it (iphlpapi, nothing is
// polled), several times for one change, and often before the network is usable.
package netchange

import (
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	mu       sync.Mutex
	watching = map[chan struct{}]bool{}
	// callback is made once: Go never frees one. It gets no pointer of ours through Windows, so
	// a late call cannot reach memory that is gone.
	callback = sync.OnceValue(func() uintptr { return windows.NewCallback(notified) })
)

// Watch gives a value on changed after the network changed; changes not yet taken are one value.
// stop ends it.
func Watch() (changed <-chan struct{}, stop func(), err error) {
	ch := make(chan struct{}, 1)
	mu.Lock()
	watching[ch] = true
	mu.Unlock()
	var handles []windows.Handle
	stop = sync.OnceFunc(func() {
		for _, handle := range handles { // without mu, which a running notification may wait for
			_ = windows.CancelMibChangeNotify2(handle)
		}
		mu.Lock()
		delete(watching, ch)
		mu.Unlock()
	})
	for _, register := range []func(uint16, uintptr, unsafe.Pointer, bool, *windows.Handle) error{
		windows.NotifyIpInterfaceChange, windows.NotifyUnicastIpAddressChange,
	} {
		var handle windows.Handle
		if err := register(windows.AF_UNSPEC, callback(), nil, false, &handle); err != nil {
			stop()
			return nil, func() {}, err
		}
		handles = append(handles, handle)
	}
	return ch, stop, nil
}

// notified runs on a thread of Windows' own, so it only leaves word and returns.
func notified(_, _, _ uintptr) uintptr {
	mu.Lock()
	defer mu.Unlock()
	for ch := range watching {
		select {
		case ch <- struct{}{}:
		default:
		}
	}
	return 0
}
