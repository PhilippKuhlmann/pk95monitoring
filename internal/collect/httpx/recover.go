package httpx

import (
	"errors"
	"log"
	"runtime/debug"
)

// ErrPanic is the error of a part whose code panicked.
var ErrPanic = errors.New("Interner Fehler beim Abfragen – Details im Server-Log")

// Recover turns a panic (a bug hit by an odd answer of a device) into *err (nil = only log it).
// The core recovers a panicking poll, but not one in a goroutine the collector started: that
// would end the whole server. Call it deferred, first in the goroutine.
func Recover(what string, err *error) {
	if r := recover(); r != nil {
		log.Printf("%s: panic: %v\n%s", what, r, debug.Stack())
		if err != nil {
			*err = ErrPanic
		}
	}
}
