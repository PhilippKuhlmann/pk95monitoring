// pk95ai is the AI add-on of PK95 Monitoring, a container of its own (Dockerfile.ai). Without it the
// monitoring cannot send anything to an AI. Configuration: docs/ki.md.
package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"

	"pk95monitoring/internal/aiaddon"
	"pk95monitoring/internal/fake/fakehetzner"
)

// version is set by the release build (-ldflags "-X main.version=…").
var version = "dev"

func main() {
	cfg := aiaddon.Config{
		Version:     version,
		Server:      strings.TrimSpace(os.Getenv("PK95AI_SERVER")),
		Token:       secret("PK95AI_TOKEN"),
		Fingerprint: strings.TrimSpace(os.Getenv("PK95AI_FINGERPRINT")),
		Key:         secret("PK95AI_HETZNER_KEY"),
		APIURL:      aiaddon.HetznerURL,
	}
	if u := strings.TrimSpace(os.Getenv("PK95AI_API_URL")); u != "" {
		cfg.APIURL = u
	}
	if os.Getenv("PK95AI_DEMO") == "1" { // a simulated AI in this process: no key, no cost, nothing leaves
		srv := fakehetzner.New()
		defer srv.Close()
		cfg.APIURL, cfg.Key = srv.URL(), fakehetzner.Key
		log.Print("demo: the AI is simulated")
	}
	a, err := aiaddon.New(cfg)
	if err != nil {
		log.Fatal(err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	log.Printf("PK95 Monitoring AI add-on %s, monitoring %s", version, cfg.Server)
	a.Run(ctx)
}

// secret reads a variable or the file its _FILE variant names (Docker secrets).
func secret(name string) string {
	if path := strings.TrimSpace(os.Getenv(name + "_FILE")); path != "" {
		b, err := os.ReadFile(path)
		if err != nil {
			log.Fatalf("%s_FILE: %v", name, err)
		}
		return strings.TrimSpace(string(b))
	}
	return strings.TrimSpace(os.Getenv(name))
}
