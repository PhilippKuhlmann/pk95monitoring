// pk95release signs the agents of a release (see "Agent releases" in DESIGN.md).
//
//	pk95release keygen KEYFILE           new key pair: private key to KEYFILE, public key printed
//	pk95release sign -version 1.2.3 DIR  writes agent-release.json and .sig next to the agents in DIR
//
// sign takes the private key from the environment variable AGENT_SIGNING_KEY (release workflow)
// or from the file given with -key.
package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"pk95monitoring/internal/agentdist"
	"pk95monitoring/internal/release"
)

const keyEnv = "AGENT_SIGNING_KEY"

func main() {
	if err := run(os.Args[1:], os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func run(args []string, out io.Writer) error {
	switch {
	case len(args) == 2 && args[0] == "keygen":
		return keygen(args[1], out)
	case len(args) > 1 && args[0] == "sign":
		fs := flag.NewFlagSet("sign", flag.ContinueOnError)
		version, keyFile := fs.String("version", "", ""), fs.String("key", "", "")
		if err := fs.Parse(args[1:]); err != nil {
			return err
		}
		if fs.NArg() != 1 {
			break
		}
		key := os.Getenv(keyEnv)
		if *keyFile != "" {
			b, err := os.ReadFile(*keyFile)
			if err != nil {
				return err
			}
			key = string(b)
		}
		return sign(*version, key, fs.Arg(0), out)
	}
	return errors.New("usage: pk95release keygen KEYFILE | sign -version V [-key KEYFILE] DIR")
}

// keygen never overwrites a key: without it the agents accept no update any more.
func keygen(path string, out io.Writer) error {
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	_, err = fmt.Fprintln(f, base64.StdEncoding.EncodeToString(priv.Seed()))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	fmt.Fprintln(out, base64.StdEncoding.EncodeToString(pub))
	return nil
}

func sign(version, key, dir string, out io.Writer) error {
	key = strings.TrimSpace(key)
	if key == "" && !release.Enabled() {
		// No key has been set up yet: agents without a built-in key check only the SHA-256.
		fmt.Fprintln(out, "::warning::agents are not signed: no key in internal/release.Keys and no "+keyEnv)
		return nil
	}
	if key == "" {
		return errors.New(keyEnv + " is missing: agents with a built-in key would refuse this release")
	}
	seed, err := base64.StdEncoding.DecodeString(key)
	if err != nil || len(seed) != ed25519.SeedSize {
		return errors.New("the signing key is not valid")
	}
	m, err := release.New(version, time.Now().Unix())
	if err != nil {
		return err
	}
	for _, t := range agentdist.Targets {
		name := release.AgentFile(t.OS, t.Arch)
		if m.Files[name], err = describe(filepath.Join(dir, name)); err != nil {
			return err
		}
	}
	raw, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return err
	}
	sig := release.Sign(ed25519.NewKeyFromSeed(seed), raw)
	// The agents check with the key in the code: a release they refuse must not go out.
	if _, err := release.Open(raw, sig); err != nil {
		return fmt.Errorf("the signing key does not belong to internal/release.Keys: %w", err)
	}
	if err := os.WriteFile(filepath.Join(dir, release.ManifestFile), raw, 0o644); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, release.SigFile), []byte(sig+"\n"), 0o644); err != nil {
		return err
	}
	fmt.Fprintf(out, "signed %d agents of version %s\n", len(m.Files), version)
	return nil
}

func describe(path string) (release.File, error) {
	f, err := os.Open(path)
	if err != nil {
		return release.File{}, err
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, f)
	return release.File{SHA256: hex.EncodeToString(h.Sum(nil)), Size: n}, err
}
