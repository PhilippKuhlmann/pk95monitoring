package web

import (
	"io/fs"
	"regexp"
	"strings"
	"testing"
)

// ownFiles returns the files of the web UI that are not part of the copy of PK95 Design (ui/).
func ownFiles(t *testing.T) map[string]string {
	t.Helper()
	out := map[string]string{}
	err := fs.WalkDir(FS, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || strings.HasPrefix(p, "ui/") {
			return err
		}
		b, err := fs.ReadFile(FS, p)
		out[p] = string(b)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// TestDesign keeps the web UI on PK95 Design (ui/): the kit it had before must not come back, colours
// come only from the variables of the package, and own classes carry the prefix mo-.
func TestDesign(t *testing.T) {
	files := ownFiles(t)
	for _, old := range []string{"app.js", "style.css", "theme.js", "logo.svg"} {
		if _, ok := files[old]; ok {
			t.Errorf("%s belongs to the old kit", old)
		}
	}
	for _, dir := range []string{"fonts", "plans"} {
		if _, err := fs.Stat(FS, dir); err == nil {
			t.Errorf("%s/ belongs to the old kit, the package has its own", dir)
		}
	}
	var (
		hex     = regexp.MustCompile(`#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b`)
		color   = regexp.MustCompile(`\b(?:rgba?|hsla?|oklch)\(`)
		class   = regexp.MustCompile(`class="([^"$<>]*)"`)
		sel     = regexp.MustCompile(`\.([a-zA-Z][\w-]*)`)
		comment = regexp.MustCompile(`(?s)/\*.*?\*/`)
		str     = regexp.MustCompile(`"[^"]*"`)
		rule    = regexp.MustCompile(`([^{}]*)\{`)
	)
	state := map[string]bool{"green": true, "yellow": true, "red": true, "blue": true} // bars of .pk-history
	own := func(c string) bool { return strings.HasPrefix(c, "pk-") || strings.HasPrefix(c, "mo-") || c == "pk" }
	for name, src := range files {
		switch {
		case strings.HasSuffix(name, ".css"):
			css := comment.ReplaceAllString(src, "")
			if m := append(hex.FindAllString(css, -1), color.FindAllString(css, -1)...); m != nil {
				t.Errorf("%s: colours %q, use the variables of the package", name, m)
			}
			for _, m := range rule.FindAllStringSubmatch(str.ReplaceAllString(css, ""), -1) {
				for _, c := range sel.FindAllStringSubmatch(m[1], -1) {
					if !own(c[1]) && !state[c[1]] && !modifier[c[1]] {
						t.Errorf("%s: class .%s in %q", name, c[1], strings.TrimSpace(m[1]))
					}
				}
			}
		default:
			for _, m := range class.FindAllStringSubmatch(src, -1) {
				for _, c := range strings.Fields(m[1]) {
					if !own(c) && !state[c] && !modifier[c] {
						t.Errorf("%s: class %q in %q", name, c, m[0])
					}
				}
			}
			for _, m := range regexp.MustCompile(`(?:style="|(?:fill|stroke|color)[:=]"?)[^";]*#[0-9a-fA-F]{3,8}\b`).FindAllString(src, -1) {
				t.Errorf("%s: colour in %q", name, m)
			}
		}
	}
}

// TestAssets finds paths of the web UI that lead to no file (a picture, script or style that was removed).
func TestAssets(t *testing.T) {
	path := regexp.MustCompile(`["'(=](/[\w./-]+\.(?:svg|png|js|css|woff2|ico|webmanifest))\b`)
	n := 0
	for name, src := range ownFiles(t) {
		for _, m := range path.FindAllStringSubmatch(src, -1) {
			n++
			if _, err := fs.Stat(FS, strings.TrimPrefix(m[1], "/")); err != nil {
				t.Errorf("%s: %s does not exist", name, m[1])
			}
		}
	}
	if n < 10 {
		t.Errorf("only %d paths found, the pattern does not fit any more", n)
	}
}

// modifier are the classes without a prefix that only stand next to or inside an own one (.mo-board.free).
var modifier = func() map[string]bool {
	m := map[string]bool{}
	for _, c := range strings.Fields("free edit moving sizing drag closed loose bare narrow mid stack one small " +
		"s-s s-m s-l s-xl a-center a-right off on done ack crit warn info rest lim sub screen idle") {
		m[c] = true
	}
	return m
}()
