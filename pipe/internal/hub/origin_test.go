package hub

import "testing"

func TestOriginIsAsTheHubSeesItself(t *testing.T) {
	for base, want := range map[string]string{
		"https://Hub.Example.workers.dev/": "https://hub.example.workers.dev",
		"https://hub.example:443":          "https://hub.example",
		"https://hub.example:8443/x":       "https://hub.example:8443",
		"http://127.0.0.1:8787":            "http://127.0.0.1:8787",
		"http://hub.example:80":            "http://hub.example",
		"http://[::1]:8787":                "http://[::1]:8787",
	} {
		if got := origin(base); got != want {
			t.Errorf("origin(%q) = %q, want %q", base, got, want)
		}
	}
}
