package main

import (
	"context"
	"flag"
	"io"
	"os"

	"github.com/Adi1231234/MeshLess/pipe/internal/forward"
)

func runForward(ctx context.Context, args []string) {
	flags := flag.NewFlagSet("forward", flag.ExitOnError)
	device := flags.String("device", "", "device id")
	target := flags.String("target", "ssh", `"ssh" for the device's SSH server, or "screen" for its screen (RFB)`)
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
	if cfg.Target != "ssh" && cfg.Target != "screen" {
		fail(`--target is "ssh" or "screen"`)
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
