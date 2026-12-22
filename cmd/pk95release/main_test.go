package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"pk95monitoring/internal/agentdist"
	"pk95monitoring/internal/release"
)

func TestSign(t *testing.T) {
	old := release.Keys
	t.Cleanup(func() { release.Keys = old })
	t.Setenv(keyEnv, "")
	dir := t.TempDir()
	for _, target := range agentdist.Targets {
		if err := os.WriteFile(filepath.Join(dir, release.AgentFile(target.OS, target.Arch)), []byte(target.OS+target.Arch), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	keyFile := filepath.Join(t.TempDir(), "keys", "release.key")
	var out bytes.Buffer
	if err := run([]string{"keygen", keyFile}, &out); err != nil {
		t.Fatal(err)
	}
	pub := strings.TrimSpace(out.String())
	if st, err := os.Stat(keyFile); err != nil || st.Mode().Perm()&0o077 != 0 {
		t.Errorf("key file: %v %v", st.Mode(), err)
	}
	if err := run([]string{"keygen", keyFile}, &out); err == nil {
		t.Error("existing key overwritten")
	}
	key, err := os.ReadFile(keyFile)
	if err != nil {
		t.Fatal(err)
	}
	sign := []string{"sign", "-version", "1.2.0", dir}
	manifest := filepath.Join(dir, release.ManifestFile)

	// No key anywhere: releases stay possible, unsigned and with a warning.
	release.Keys = ""
	out.Reset()
	if err := run(sign, &out); err != nil || !strings.Contains(out.String(), "::warning::") {
		t.Errorf("without a key: %v %q", err, out.String())
	}
	// Only one of the two halves: the release must fail, its agents would refuse updates.
	t.Setenv(keyEnv, string(key))
	if err := run(sign, &out); err == nil {
		t.Error("signed although the agents know no key")
	}
	release.Keys = pub
	t.Setenv(keyEnv, "")
	if err := run(sign, &out); err == nil {
		t.Error("no error without the private key")
	}
	if _, err := os.Stat(manifest); err == nil {
		t.Error("manifest written by a failed run")
	}

	t.Setenv(keyEnv, string(key))
	if err := run([]string{"sign", "-version", "main", dir}, &out); err == nil {
		t.Error("signed a version that is none")
	}
	if err := run(sign, &out); err != nil {
		t.Fatal(err)
	}
	m, sig := agentdist.NewCatalog(dir, "1.2.0").Signed()
	for _, target := range agentdist.Targets {
		if _, err := release.Agent([]byte(m), sig, "1.2.0", target.OS, target.Arch); err != nil {
			t.Errorf("%s/%s: %v", target.OS, target.Arch, err)
		}
	}
}
