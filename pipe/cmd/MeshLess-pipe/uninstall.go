package main

import (
	"context"
	"fmt"
	"os"

	"github.com/Adi1231234/MeshLess/pipe/internal/leave"
)

// reportUninstall tells the hub this PC is being uninstalled; install/uninstall.ps1 calls it
// first. Its outcome goes to standard output: the uninstall goes on either way.
func reportUninstall(ctx context.Context, args []string) {
	_, cfg := loadConfig(args)
	if err := leave.Report(ctx, cfg.Hub, cfg.ID, cfg.Token); err != nil {
		fmt.Println("The hub was not told:", err)
		os.Exit(1)
	}
	fmt.Println("The hub knows MeshLess is leaving this PC.")
}
