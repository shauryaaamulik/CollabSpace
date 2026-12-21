package api

import (
	"sync"
	"time"
)

// limiter is a fixed-window counter per key. It is in memory, which is enough
// for the single backend instance this app runs as.
type limiter struct {
	mu     sync.Mutex
	max    int
	window time.Duration
	reset  time.Time
	hits   map[string]int
}

func newLimiter(maxHits int, window time.Duration) *limiter {
	return &limiter{max: maxHits, window: window, hits: map[string]int{}}
}

func (l *limiter) allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if now := time.Now(); now.After(l.reset) {
		l.hits, l.reset = map[string]int{}, now.Add(l.window)
	}
	l.hits[key]++
	return l.hits[key] <= l.max
}
