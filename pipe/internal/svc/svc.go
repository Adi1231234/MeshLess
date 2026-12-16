// Package svc runs the device side as a Windows service (or a system service elsewhere) that
// starts at boot, before anyone signs in, and is restarted if it ever stops by itself.
package svc

import (
	"context"
	"log"
	"path/filepath"

	"github.com/Adi1231234/meshless/pipe/internal/serve"
	"github.com/kardianos/service"
	"gopkg.in/natefinch/lumberjack.v2"
)

const Name = "meshless-pipe"

type program struct {
	cfg    serve.Config
	cancel context.CancelFunc
}

func (p *program) Start(service.Service) error {
	ctx, cancel := context.WithCancel(context.Background())
	p.cancel = cancel
	go serve.Run(ctx, p.cfg)
	return nil
}

func (p *program) Stop(service.Service) error {
	p.cancel()
	return nil
}

// New describes the service that runs `service run --config <configPath>`.
func New(configPath string, cfg serve.Config) (service.Service, error) {
	return service.New(&program{cfg: cfg}, &service.Config{
		Name:        Name,
		DisplayName: "meshless pipe",
		Description: "Direct peer-to-peer access to this computer for its administrators (meshless).",
		Arguments:   []string{"service", "run", "--config", configPath},
		Option: service.KeyValue{
			"StartType":              "automatic",
			"OnFailure":              "restart",
			"OnFailureDelayDuration": "5s",
			"OnFailureResetPeriod":   60,
		},
	})
}

// LogBeside sends the log to pipe.log next to the config file, rotated at 5 MB, 3 kept.
func LogBeside(configPath string) {
	log.SetOutput(&lumberjack.Logger{
		Filename:   filepath.Join(filepath.Dir(configPath), "pipe.log"),
		MaxSize:    5,
		MaxBackups: 3,
	})
}
