// Package web holds the web UI (vanilla JS single page app), embedded into the binary.
package web

import "embed"

// FS contains the page (index.html) with its scripts and styles, the status page (status.html,
// status.js) and ui, an unchanged copy of PK95 Design.
//
//go:embed ui *.html *.js *.css
var FS embed.FS
