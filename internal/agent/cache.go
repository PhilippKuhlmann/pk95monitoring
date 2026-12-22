package agent

import (
	"context"
	"sync"
	"time"
)

// periodic caches the result of an expensive probe (update search, event log) and refreshes
// it every `every`; after an error it tries again after `retry`. With background refreshes a
// slow probe never delays a report: Get returns the previous value meanwhile. A failed refresh
// keeps the last good value until it is older than maxAge; from then on Get returns the error
// along with it, so a probe that stopped working cannot report "ok" for ever.
type periodic[T any] struct {
	every, retry, timeout time.Duration
	maxAge                time.Duration // 0 = the first error counts
	slots                 chan struct{} // optional: refreshes of all probes that share it take one
	fn                    func(context.Context) (T, error)
	now                   func() time.Time

	mu      sync.Mutex
	val     T
	err     error
	have    bool // val/err hold a result
	good    bool // val came from a successful run
	goodAt  time.Time
	next    time.Time
	running bool
	again   bool          // Invalidate was called during a refresh: run again right after it
	done    chan struct{} // closed when the running refresh finishes
}

func newPeriodic[T any](every, retry, timeout time.Duration, fn func(context.Context) (T, error)) *periodic[T] {
	return &periodic[T]{every: every, retry: retry, timeout: timeout, maxAge: staleAfter * every, fn: fn, now: time.Now}
}

// staleAfter is how many refresh periods a value outlives failing refreshes.
const staleAfter = 3

// failFast makes the first error count: the state may have changed since the last good value.
func (p *periodic[T]) failFast() *periodic[T] {
	p.maxAge = 0
	return p
}

// limited makes refreshes wait for one of the shared slots (not counted in the timeout).
func (p *periodic[T]) limited(slots chan struct{}) *periodic[T] {
	p.slots = slots
	return p
}

// start begins a due refresh without waiting for it.
func (p *periodic[T]) start() { _, _, _ = p.Get(context.Background(), false) }

// starter is a periodic of any type.
type starter interface{ start() }

// startAll starts several probes side by side; waiting for them one after another then takes
// as long as the slowest, not as long as all together.
func startAll(probes ...starter) {
	for _, p := range probes {
		p.start()
	}
}

// Get returns the cached result and whether there is one. When the result is due, a refresh
// starts; with wait the call blocks until it is finished (or ctx ends).
func (p *periodic[T]) Get(ctx context.Context, wait bool) (T, error, bool) {
	p.mu.Lock()
	if !p.running && !p.now().Before(p.next) {
		p.running = true
		p.done = make(chan struct{})
		go p.refresh()
	}
	done := p.done
	running := p.running
	p.mu.Unlock()

	if wait && running {
		select {
		case <-done:
		case <-ctx.Done():
		}
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.val, p.err, p.have
}

// Invalidate makes the next Get refresh (the inputs of the probe changed).
func (p *periodic[T]) Invalidate() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.running {
		p.again = true
	} else {
		p.next = time.Time{}
	}
}

func (p *periodic[T]) refresh() {
	if p.slots != nil {
		p.slots <- struct{}{}
		defer func() { <-p.slots }()
	}
	ctx, cancel := context.WithTimeout(context.Background(), p.timeout)
	defer cancel()
	v, err := p.fn(ctx)

	p.mu.Lock()
	defer p.mu.Unlock()
	switch {
	case err == nil:
		p.val, p.err, p.good, p.goodAt, p.next = v, nil, true, p.now(), p.now().Add(p.every)
	case p.good:
		// Keep the last good value (a little stale is better than an error) and retry sooner.
		p.next = p.now().Add(p.retry)
		if p.now().Sub(p.goodAt) >= p.maxAge {
			p.err = err
		}
	default:
		p.val, p.err, p.next = v, err, p.now().Add(p.retry)
	}
	if p.again {
		p.next, p.again = time.Time{}, false
	}
	p.have = true
	p.running = false
	close(p.done)
}

// firstResult returns the cached result of p, waiting only while there is none yet.
func firstResult[T any](ctx context.Context, p *periodic[T]) (T, error, bool) {
	v, err, have := p.Get(ctx, false)
	if !have {
		v, err, have = p.Get(ctx, true)
	}
	return v, err, have
}
