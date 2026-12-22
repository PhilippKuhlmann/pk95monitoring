package release

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"
)

func testKey(t *testing.T) (string, ed25519.PrivateKey) {
	t.Helper()
	pub, priv, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	return base64.StdEncoding.EncodeToString(pub), priv
}

func setKeys(t *testing.T, keys string) {
	t.Helper()
	old := Keys
	Keys = keys
	t.Cleanup(func() { Keys = old })
}

func manifest(t *testing.T, change func(*Manifest)) []byte {
	t.Helper()
	m, err := New("1.2.0", 1)
	if err != nil {
		t.Fatal(err)
	}
	m.Files["pk95agent-linux-amd64"] = File{SHA256: strings.Repeat("a", 64), Size: 10}
	if change != nil {
		change(&m)
	}
	raw, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func TestAgent(t *testing.T) {
	pub, priv := testKey(t)
	next, nextPriv := testKey(t)
	_, foreign := testKey(t)
	setKeys(t, pub+", "+next)
	good := manifest(t, nil)
	otherProduct := manifest(t, func(m *Manifest) { m.Product = "pk95patch" })
	badSum := manifest(t, func(m *Manifest) { m.Files["pk95agent-linux-amd64"] = File{SHA256: "xyz", Size: 1} })
	for _, tc := range []struct {
		name             string
		raw              []byte
		sig, version, os string
		ok               bool
	}{
		{"signed", good, Sign(priv, good), "1.2.0", "linux", true},
		{"with line break", good, Sign(priv, good) + "\n", "1.2.0", "linux", true},
		{"signed with the next key", good, Sign(nextPriv, good), "1.2.0", "linux", true},
		{"foreign key", good, Sign(foreign, good), "1.2.0", "linux", false},
		{"not signed", good, "", "1.2.0", "linux", false},
		{"nothing", nil, "", "1.2.0", "linux", false},
		{"no base64", good, "%%%", "1.2.0", "linux", false},
		{"changed", manifest(t, func(m *Manifest) { m.Released = 2 }), Sign(priv, good), "1.2.0", "linux", false},
		{"signature without the prefix", good, base64.StdEncoding.EncodeToString(ed25519.Sign(priv, good)), "1.2.0", "linux", false},
		{"other version than offered", good, Sign(priv, good), "1.3.0", "linux", false},
		{"other platform", good, Sign(priv, good), "1.2.0", "windows", false},
		{"other product", otherProduct, Sign(priv, otherProduct), "1.2.0", "linux", false},
		{"bad checksum", badSum, Sign(priv, badSum), "1.2.0", "linux", false},
	} {
		f, err := Agent(tc.raw, tc.sig, tc.version, tc.os, "amd64")
		if (err == nil) != tc.ok || tc.ok && f.Size != 10 {
			t.Errorf("%s: %+v %v", tc.name, f, err)
		}
	}
}

// TestUnreadableKey: a build with a broken key refuses everything instead of skipping the check.
func TestUnreadableKey(t *testing.T) {
	_, priv := testKey(t)
	setKeys(t, "broken")
	raw := manifest(t, nil)
	if !Enabled() {
		t.Error("a broken key switches the check off")
	}
	if _, err := Open(raw, Sign(priv, raw)); err == nil {
		t.Error("accepted without a readable key")
	}
}

// With an unreadable key in the code the agents would refuse every update.
func TestBuiltInKeys(t *testing.T) {
	if !Enabled() {
		t.Fatal("no public key built in")
	}
	if got, want := len(publicKeys()), len(strings.Split(Keys, ",")); got != want {
		t.Errorf("%d of %d built-in keys are readable", got, want)
	}
}
