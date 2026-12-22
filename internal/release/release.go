// Package release describes signed agent releases: a manifest with the version and the SHA-256 of
// every agent binary, signed with the vendor's Ed25519 key (same scheme as PK95 Patch). The
// server only passes manifest and signature on; the agent checks them with the public key built
// into it, so a server cannot make its agents run anything but a genuine release.
package release

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"pk95monitoring/internal/model"
)

// Keys are the public keys agent releases are signed with (base64, separated by commas: an old
// and a new one while the key changes). Empty: this build knows no key and checks only the
// SHA-256 the server sends. A string, so that a build can set it (-ldflags -X).
var Keys = "q3UwbJAsvLuSZrJyh2I6yIs13MgAunIyrwl0vuSWdo4="

const (
	product      = "pk95monitoring-agent"
	ManifestFile = "agent-release.json"
	SigFile      = "agent-release.json.sig"
	signPrefix   = "pk95monitoring agent release v1\n" // a signature for anything else is none for a release
	// MaxManifest and MaxFile limit the size of a manifest and of one binary.
	MaxManifest = 64 << 10
	MaxFile     = 256 << 20
)

// File is one file of a release.
type File struct {
	SHA256 string `json:"sha256"` // lower-case hex
	Size   int64  `json:"size"`
}

// Manifest describes a release; its exact bytes are signed.
type Manifest struct {
	Product  string          `json:"product"`
	Version  string          `json:"version"`
	Released int64           `json:"released"`
	Files    map[string]File `json:"files"`
}

// AgentFile is the file name of an agent build, e.g. pk95agent-windows-amd64.exe.
func AgentFile(goos, goarch string) string {
	name := "pk95agent-" + goos + "-" + goarch
	if goos == "windows" {
		name += ".exe"
	}
	return name
}

var sumRe = regexp.MustCompile(`^[0-9a-f]{64}$`)

// Enabled reports whether this build can check releases. A key that is set but unreadable
// counts too: such a build must refuse updates, not skip the check.
func Enabled() bool { return strings.TrimSpace(Keys) != "" }

func publicKeys() []ed25519.PublicKey {
	var out []ed25519.PublicKey
	for _, k := range strings.Split(Keys, ",") {
		if b, err := base64.StdEncoding.DecodeString(strings.TrimSpace(k)); err == nil && len(b) == ed25519.PublicKeySize {
			out = append(out, b)
		}
	}
	return out
}

// New returns an empty manifest of a version.
func New(version string, released int64) (Manifest, error) {
	if _, ok := model.Version(version); !ok {
		return Manifest{}, fmt.Errorf("version %q: want X.Y.Z", version)
	}
	return Manifest{Product: product, Version: version, Released: released, Files: map[string]File{}}, nil
}

// Sign signs the bytes of a manifest.
func Sign(key ed25519.PrivateKey, raw []byte) string {
	return base64.StdEncoding.EncodeToString(ed25519.Sign(key, append([]byte(signPrefix), raw...)))
}

// Open checks the signature first and then the content of a manifest.
func Open(raw []byte, sig string) (Manifest, error) {
	var m Manifest
	if len(raw) == 0 || strings.TrimSpace(sig) == "" {
		return m, errors.New("die Version ist nicht signiert")
	}
	if len(raw) > MaxManifest {
		return m, errors.New("die Beschreibung der Version ist zu groß")
	}
	s, err := base64.StdEncoding.DecodeString(strings.TrimSpace(sig))
	ok := false
	for _, k := range publicKeys() {
		ok = ok || err == nil && ed25519.Verify(k, append([]byte(signPrefix), raw...), s)
	}
	if !ok {
		return m, errors.New("die Signatur der Version stimmt nicht")
	}
	if err := json.Unmarshal(raw, &m); err != nil {
		return m, errors.New("die Beschreibung der Version ist nicht lesbar")
	}
	if _, ok := model.Version(m.Version); !ok || m.Product != product {
		return m, errors.New("die Beschreibung gehört nicht zum Agent von PK95 Monitoring")
	}
	for name, f := range m.Files {
		if !sumRe.MatchString(f.SHA256) || f.Size <= 0 || f.Size > MaxFile {
			return m, fmt.Errorf("die Beschreibung der Datei %q ist ungültig", name)
		}
	}
	return m, nil
}

// Agent checks the manifest and returns the agent binary it lists for exactly this version and
// platform.
func Agent(raw []byte, sig, version, goos, goarch string) (File, error) {
	m, err := Open(raw, sig)
	if err != nil {
		return File{}, err
	}
	if m.Version != version {
		return File{}, fmt.Errorf("signiert ist die Version %s, angeboten wird %s", m.Version, version)
	}
	f, ok := m.Files[AgentFile(goos, goarch)]
	if !ok {
		return File{}, fmt.Errorf("die Version %s enthält keinen Agent für %s/%s", version, goos, goarch)
	}
	return f, nil
}
