package main

import (
	"context"
	"fmt"
	"os"

	"github.com/Adi1231234/MeshLess/pipe/internal/leave"
)

// reportUninstall tells the hub this PC is being uninstalled; install/uninstall.ps1 calls it once
// the service is out and before it deletes the program. Its outcome goes to standard output: the uninstall goes on either way.
func reportUninstall(ctx context.Context, args []string) {
	_, cfg := loadConfig(args)
	if cfg.ID == "" {
		fmt.Println("This PC was never let in, so the hub has nothing to be told.")
		return
	}
	auth, err := cfg.Auth()
	if err == nil {
		err = leave.Report(ctx, cfg.Hub, cfg.ID, auth)
	}
	if err != nil {
		fmt.Println("The hub was not told:", err)
		os.Exit(1)
	}
	fmt.Println("The hub knows MeshLess is leaving this PC.")
}
