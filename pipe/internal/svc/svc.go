// Package svc runs the device side as a Windows service (or a system service elsewhere) that
// starts at boot, before anyone signs in, and is restarted if it ever stops by itself.
package svc

import (
	"context"
	"log"
	"path/filepath"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/serve"
	"github.com/kardianos/service"
	"gopkg.in/natefinch/lumberjack.v2"
)

const name = "MeshLess-pipe"

// stopWait bounds how long Stop waits for the device side to close its connections: Windows
// expects a service to stop within a few seconds.
const stopWait = 5 * time.Second

type program struct {
	cfg    serve.Config
	cancel context.CancelFunc
	done   chan struct{}
}

func (p *program) Start(service.Service) error {
	ctx, cancel := context.WithCancel(context.Background())
	p.cancel, p.done = cancel, make(chan struct{})
	go func() {
		serve.Run(ctx, p.cfg)
		close(p.done)
	}()
	return nil
}

// Stop ends the device side and waits until it has closed its connections, so the program does
// not exit (on a stop, an update or a restart of Windows) before clients are told.
func (p *program) Stop(service.Service) error {
	p.cancel()
	select {
	case <-p.done:
	case <-time.After(stopWait):
		log.Printf("stop: connections still closing after %s", stopWait)
	}
	return nil
}

// New describes the service that runs `service run --config <configPath>`.
func New(configPath string, cfg serve.Config) (service.Service, error) {
	return service.New(&program{cfg: cfg}, registration(configPath))
}

// registration is the service's registration with Windows: made by `service install` on a first
// install, and given again to the service already there by Configure on every update.
func registration(configPath string) *service.Config {
	return &service.Config{
		Name:        name,
		DisplayName: "MeshLess pipe",
		Description: "Direct peer-to-peer access to this computer for its administrators (MeshLess).",
		Arguments:   []string{"service", "run", "--config", configPath},
		Option: service.KeyValue{
			"StartType":              "automatic",
			"OnFailure":              "restart",
			"OnFailureDelayDuration": "5s",
			"OnFailureResetPeriod":   60,
		},
	}
}

// LogBeside sends the log to pipe.log next to the config file, rotated at 5 MB, 3 kept.
func LogBeside(configPath string) {
	log.SetOutput(&lumberjack.Logger{
		Filename:   filepath.Join(filepath.Dir(configPath), "pipe.log"),
		MaxSize:    5,
		MaxBackups: 3,
	})
}
