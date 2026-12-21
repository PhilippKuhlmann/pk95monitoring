// Package deploy has only the test of the host helper updater.sh.
package deploy

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// fakeDocker plays Docker with one container: the running image is in $STATE/image, the image
// ":latest" points to in $STATE/latest. Images named in $BROKEN do not start.
const fakeDocker = `#!/bin/sh
echo "$*" >>"$STATE/calls"
img=$(cat "$STATE/image")
case "$1 $2" in
"compose pull") [ -z "${PULL_FAILS:-}" ] || { echo "manifest unknown"; exit 1; }; echo new >"$STATE/latest" ;;
"compose up") cp "$STATE/latest" "$STATE/image" ;;
"tag old") echo old >"$STATE/latest" ;;
"logs --tail") echo "panic: broken" ;;
"inspect -f")
	case "$3" in
	'{{.Image}}') echo "$img" ;;
	'{{.Config.Image}}') echo "example/mon:latest" ;;
	*) case " $BROKEN " in *" $img "*) echo "restarting starting 4" ;; *) echo "running healthy 0" ;; esac ;;
	esac ;;
*) exit 9 ;;
esac
`

// fakeSetpriv runs the command like setpriv, but only inside the data directory $DATA and without
// a path through it: the volume's owner may not pass the directories above a named volume
// (/var/lib/docker is 0710 root), so an absolute path would fail there.
const fakeSetpriv = `#!/bin/sh
while [ "$1" != -- ]; do shift; done
shift
[ "$(pwd -P)" = "$(cd "$DATA" && pwd -P)" ] || { echo "setpriv: not in the data directory: $(pwd)" >&2; exit 98; }
for a; do case "$a" in "$DATA"*) echo "setpriv: path through the data directory: $a" >&2; exit 98 ;; esac; done
exec "$@"
`

func TestUpdaterRun(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script for Linux")
	}
	script, err := filepath.Abs("updater.sh")
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		name, tag, broken, pullFails, updateSh string
		state                                  string
		code                                   int
		image, log                             string
	}{
		{name: "updated", tag: "v1.3.0", state: "done", image: "new"},
		{name: "new version broken", tag: "v1.3.0", broken: "new", state: "failed", code: 3, image: "old", log: "panic: broken"},
		{name: "both broken", tag: "v1.3.0", broken: "new old", state: "failed", code: 4, image: "old", log: "Auch die bisherige"},
		{name: "pull fails", tag: "v1.3.0", pullFails: "1", state: "failed", code: 1, image: "old", log: "manifest unknown"},
		{name: "own update.sh", tag: "v1.3.0", updateSh: "echo built $1", state: "done", image: "old", log: "built v1.3.0"},
		{name: "own update.sh fails", tag: "v1.3.0", updateSh: "exit 7", state: "failed", code: 7, image: "old"},
		{name: "bad tag", tag: "v1;reboot", state: "failed", code: 2, image: "old"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			root := t.TempDir()
			bin, data, dir := filepath.Join(root, "bin"), filepath.Join(root, "data"), filepath.Join(root, "compose")
			write := func(path, s string, mode os.FileMode) {
				t.Helper()
				if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(path, []byte(s), mode); err != nil {
					t.Fatal(err)
				}
			}
			write(filepath.Join(bin, "docker"), fakeDocker, 0o755)
			write(filepath.Join(bin, "setpriv"), fakeSetpriv, 0o755)
			write(filepath.Join(bin, "stat"), "#!/bin/sh\necho 10001\n", 0o755)
			write(filepath.Join(bin, "sleep"), "#!/bin/sh\n", 0o755)
			write(filepath.Join(root, "image"), "old\n", 0o644)
			write(filepath.Join(root, "latest"), "old\n", 0o644)
			write(filepath.Join(dir, "docker-compose.yml"), "", 0o644)
			if c.updateSh != "" {
				write(filepath.Join(dir, "update.sh"), "#!/bin/sh\n"+c.updateSh+"\n", 0o755)
			}
			write(filepath.Join(data, "update", "request.json"), `{"requested":1,"tag":"`+c.tag+`"}`, 0o644)

			cmd := exec.Command("sh", script, "run", "mon", data, dir, "mon")
			cmd.Env = append(os.Environ(), "PATH="+bin+":"+os.Getenv("PATH"), "STATE="+root, "DATA="+data, "BROKEN="+c.broken, "PULL_FAILS="+c.pullFails)
			out, err := cmd.CombinedOutput()
			if err != nil && c.code != 2 {
				t.Fatalf("%v: %s", err, out)
			}
			var st struct {
				State string `json:"state"`
				Code  int    `json:"code"`
			}
			b, err := os.ReadFile(filepath.Join(data, "update", "status.json"))
			if err != nil || json.Unmarshal(b, &st) != nil || st.State != c.state || st.Code != c.code {
				t.Errorf("status %s (%v), want %s %d; %s", b, err, c.state, c.code, out)
			}
			if b, _ := os.ReadFile(filepath.Join(root, "image")); strings.TrimSpace(string(b)) != c.image {
				t.Errorf("running image %s, want %s", b, c.image)
			}
			if b, _ := os.ReadFile(filepath.Join(data, "update", "update.log")); !strings.Contains(string(b), c.log) {
				t.Errorf("log %q, want %q", b, c.log)
			}
			if _, err := os.Stat(filepath.Join(data, "update", "request.json")); err == nil {
				t.Error("request still there")
			}
		})
	}
}
