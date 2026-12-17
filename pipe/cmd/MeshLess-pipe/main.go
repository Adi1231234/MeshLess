// MeshLess-pipe: the device service, and the client that forwards a device's port to this machine.
//
//	MeshLess-pipe serve   --config FILE
//	MeshLess-pipe service install|uninstall|start|stop|run --config FILE
//	MeshLess-pipe forward --device ID [--target ssh|screen|tcp:PORT] [--listen 127.0.0.1:0] [--until-stdin-closes]
//	MeshLess-pipe screen-helper   (started by the service itself, see internal/session)
//	MeshLess-pipe report-uninstall --config FILE   (tell the hub this PC is being uninstalled)
//
// forward reads the hub URL and the client token from MESHLESS_HUB and MESHLESS_TOKEN.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"os/signal"
	"path/filepath"

	"github.com/Adi1231234/MeshLess/pipe/internal/forward"
	"github.com/Adi1231234/MeshLess/pipe/internal/screen"
	"github.com/Adi1231234/MeshLess/pipe/internal/serve"
	"github.com/Adi1231234/MeshLess/pipe/internal/svc"
	"github.com/kardianos/service"
)

func main() {
	if len(os.Args) < 2 {
		fail("usage: MeshLess-pipe serve|service|forward|screen-helper|report-uninstall ...")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	switch os.Args[1] {
	case "serve":
		_, cfg := loadConfig(os.Args[2:])
		serve.Run(ctx, cfg)
	case "service":
		runService(os.Args[2:])
	case "forward":
		runForward(ctx, os.Args[2:])
	case "report-uninstall":
		reportUninstall(ctx, os.Args[2:])
	case "screen-helper":
		if err := screen.RunHelper(); err != nil {
			fail(err.Error())
		}
	default:
		fail("unknown command " + os.Args[1])
	}
}

func runService(args []string) {
	if len(args) < 1 {
		fail("usage: MeshLess-pipe service install|uninstall|start|stop|run --config FILE")
	}
	path, cfg := loadConfig(args[1:])
	s, err := svc.New(path, cfg)
	if err != nil {
		fail(err.Error())
	}
	if args[0] == "run" {
		svc.LogBeside(path)
		err = s.Run()
	} else {
		err = service.Control(s, args[0])
	}
	if err != nil {
		fail(err.Error())
	}
}

func runForward(ctx context.Context, args []string) {
	flags := flag.NewFlagSet("forward", flag.ExitOnError)
	device := flags.String("device", "", "device id")
	target := flags.String("target", "ssh", `"ssh", "screen", or "tcp:<port>" for an allowed port on the device`)
	listen := flags.String("listen", "127.0.0.1:0", "local address to listen on")
	owned := flags.Bool("until-stdin-closes", false, "stop when stdin closes: for a program that owns this one")
	_ = flags.Parse(args)
	if *owned {
		ctx = untilStdinCloses(ctx)
	}
	cfg := forward.Config{Hub: os.Getenv("MESHLESS_HUB"), Token: os.Getenv("MESHLESS_TOKEN"),
		Device: *device, Listen: *listen, Target: *target}
	if cfg.Hub == "" || cfg.Token == "" || cfg.Device == "" {
		fail("forward needs --device, and MESHLESS_HUB and MESHLESS_TOKEN in the environment")
	}
	if err := forward.Run(ctx, cfg); err != nil {
		fail(err.Error())
	}
}

// untilStdinCloses ends ctx when stdin closes, which happens however the parent holding it ends.
func untilStdinCloses(ctx context.Context) context.Context {
	ctx, cancel := context.WithCancel(ctx)
	go func() {
		_, _ = io.Copy(io.Discard, os.Stdin)
		cancel()
	}()
	return ctx
}

func loadConfig(args []string) (string, serve.Config) {
	flags := flag.NewFlagSet("config", flag.ExitOnError)
	path := flags.String("config", "", "config file (JSON: hub, id, token, admin_keys, ports)")
	_ = flags.Parse(args)
	abs, err := filepath.Abs(*path) // the service must find it from any working folder
	if err != nil {
		fail(err.Error())
	}
	*path = abs
	var cfg serve.Config
	data, err := os.ReadFile(*path)
	if err == nil {
		err = json.Unmarshal(data, &cfg)
	}
	if err != nil || cfg.Hub == "" || cfg.ID == "" || cfg.Token == "" {
		fail(fmt.Sprintf("config %q: needs hub, id and token (%v)", *path, err))
	}
	if cfg.HostKeyFile == "" {
		cfg.HostKeyFile = filepath.Join(filepath.Dir(*path), "ssh_host_ed25519_key")
	}
	return *path, cfg
}

func fail(message string) {
	log.SetOutput(os.Stderr)
	log.Fatal(message)
}
