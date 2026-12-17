package main

import (
	"context"
	"flag"
	"io"
	"os"
	"slices"

	"github.com/Adi1231234/MeshLess/pipe/internal/forward"
)

// The device's channels (docs/protocol.md).
var targets = []string{"ssh", "screen", "control", "files", "shell"}

func runForward(ctx context.Context, args []string) {
	flags := flag.NewFlagSet("forward", flag.ExitOnError)
	device := flags.String("device", "", "device id")
	target := flags.String("target", "ssh", `the device's "ssh" server, its "screen" (RFB), or the site's "control", "files" or "shell"`)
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
	if !slices.Contains(targets, cfg.Target) {
		fail(`--target is "ssh", "screen", "control", "files" or "shell"`)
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
