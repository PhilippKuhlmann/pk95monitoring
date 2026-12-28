// Package aiproto is the contract between PK95 Monitoring and its AI add-on (cmd/pk95ai), a program
// of its own that is installed separately. The add-on asks the server for work and delivers the
// result; the server never connects to the add-on and knows neither the address nor the key of the
// AI. Both sides import this package and nothing else of each other.
package aiproto

import "math"

// Version is raised by every change one side cannot understand without the other.
const Version = 1

// Paths of the server, below its address. Every request carries "Authorization: Bearer <token>".
const (
	PathHello  = "/addon/v1/hello"
	PathNext   = "/addon/v1/next"
	PathResult = "/addon/v1/result"
)

// TokenPrefix starts every token of an add-on.
const TokenPrefix = "pk95ai_"

// Models suggested in the settings: DefaultModel to explain an anomaly, DefaultReviewModel for the
// review, which has to weigh many facts against each other.
const (
	DefaultModel       = "zai-org/GLM-5.3-Flash"
	DefaultReviewModel = "zai-org/GLM-5.3"
)

// Model is a model the add-on can ask, with its price in EUR per million tokens without VAT.
type Model struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Note   string  `json:"note,omitempty"` // German, for the settings
	Input  float64 `json:"input"`
	Cached float64 `json:"cached"`
	Output float64 `json:"output"`
	AsOf   string  `json:"as_of"` // month of the price list, e.g. "2026-11"
}

// Usage is what a request used, as the provider counted it.
type Usage struct {
	Input     int `json:"input"`
	Cached    int `json:"cached"`    // part of Input
	Output    int `json:"output"`    // with Reasoning
	Reasoning int `json:"reasoning"` // part of Output
}

// Cost is the price of a request in EUR.
func (m Model) Cost(u Usage) float64 {
	cached := min(u.Cached, u.Input)
	return (float64(u.Input-cached)*m.Input + float64(cached)*m.Cached + float64(u.Output)*m.Output) / 1e6
}

// Estimate is an upper limit for the tokens of a text: German words and JSON need about a token
// for three bytes, long numbers more.
func Estimate(bytes int) int { return int(math.Ceil(float64(bytes) / 2.5)) }

// Hello is sent at the start and every minute.
type Hello struct {
	Protocol int     `json:"protocol"`
	Version  string  `json:"version"`
	Provider string  `json:"provider"` // e.g. "Hetzner Inference API"
	Region   string  `json:"region"`   // German, e.g. "EU (Deutschland, Finnland)"
	Models   []Model `json:"models"`
	Problem  string  `json:"problem,omitempty"` // German: why it cannot ask the AI (key refused …)
}

// HelloReply answers a Hello, also one with another protocol.
type HelloReply struct {
	Protocol int    `json:"protocol"`
	Version  string `json:"version"`
	Problem  string `json:"problem,omitempty"`
}

// Message is one message of a request.
type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// Job is one request to the AI. The add-on sends the messages as they are.
type Job struct {
	ID        int64     `json:"id"`
	Model     string    `json:"model"`
	Messages  []Message `json:"messages"`
	MaxTokens int       `json:"max_tokens"`
}

// Result is the outcome of a Job.
type Result struct {
	ID         int64  `json:"id"`
	Text       string `json:"text"`
	Truncated  bool   `json:"truncated,omitempty"` // the AI reached MaxTokens
	Usage      Usage  `json:"usage"`
	DurationMS int64  `json:"duration_ms"`
	Request    string `json:"request"`         // body as sent
	Response   string `json:"response"`        // body as received
	Error      string `json:"error,omitempty"` // German
	// Unknown: the request was sent, but whether the AI worked on it (and it costs something) is not known.
	Unknown bool `json:"unknown,omitempty"`
}
