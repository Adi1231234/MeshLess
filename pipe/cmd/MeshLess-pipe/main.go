// MeshLess-pipe: the device service, and the client that forwards a device's port to this machine.
//
//	MeshLess-pipe serve   --config FILE
//	MeshLess-pipe service install|configure|uninstall|start|stop|run --config FILE
//	MeshLess-pipe forward --device ID [--target ssh|screen] [--listen 127.0.0.1:0] [--until-stdin-closes]
//	MeshLess-pipe screen-helper   (started by the service itself, see internal/session)
//	MeshLess-pipe show-command|show-here APP LINE   (a command shown on the screen, internal/show)
//	MeshLess-pipe report-uninstall --config FILE   (tell the hub this PC is being uninstalled)
//	MeshLess-pipe version
//
// forward reads the hub URL and the client token from MESHLESS_HUB and MESHLESS_TOKEN.
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"os/signal"
	"path/filepath"

	"github.com/Adi1231234/MeshLess/pipe/internal/screen"
	"github.com/Adi1231234/MeshLess/pipe/internal/serve"
	"github.com/Adi1231234/MeshLess/pipe/internal/show"
	"github.com/Adi1231234/MeshLess/pipe/internal/svc"
	"github.com/kardianos/service"
)

// version is the release tag, set at build time (-ldflags "-X main.version=v1.2.3").
var version = "dev"

func main() {
	if len(os.Args) < 2 {
		fail("usage: MeshLess-pipe serve|service|forward|screen-helper|show-command|show-here|report-uninstall|version ...")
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
	case "show-command", "show-here":
		os.Exit(show.Main(os.Args[1:]))
	case "version":
		fmt.Println(version)
	default:
		fail("unknown command " + os.Args[1])
	}
}

func runService(args []string) {
	if len(args) < 1 {
		fail("usage: MeshLess-pipe service install|configure|uninstall|start|stop|run --config FILE")
	}
	path, cfg := loadConfig(args[1:])
	s, err := svc.New(path, cfg)
	if err != nil {
		fail(err.Error())
	}
	switch args[0] {
	case "run":
		svc.LogBeside(path)
		err = s.Run()
	case "configure": // the service already there takes this program's registration (an update)
		err = svc.Configure(path)
	default:
		err = service.Control(s, args[0])
	}
	if err != nil {
		fail(err.Error())
	}
}

// loadConfig reads the config named by --config, by its absolute path: the service must find
// it from any working folder.
func loadConfig(args []string) (string, serve.Config) {
	flags := flag.NewFlagSet("config", flag.ExitOnError)
	path := flags.String("config", "", "config file (JSON: hub, id, admin_keys; only hub is needed)")
	_ = flags.Parse(args)
	abs, err := filepath.Abs(*path)
	if err != nil {
		fail(err.Error())
	}
	cfg, err := serve.LoadConfig(abs)
	if err != nil {
		fail(err.Error())
	}
	cfg.Version = version
	return abs, cfg
}

// fail ends the program with message as the last line of its stderr, plain: the program that
// started it shows that line as the reason (the MCP does), and the service's log has its own
// timestamps. Nothing is logged after it: a connection just given up logs its end from a goroutine
// of its own, about now.
func fail(message string) {
	log.SetOutput(io.Discard)
	fmt.Fprintln(os.Stderr, message)
	os.Exit(1)
}
