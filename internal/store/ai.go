package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"strings"
)

// States of an AI analysis.
const (
	AIQueued  = "queued"  // waits for the add-on
	AIRunning = "running" // the add-on took it
	AIDone    = "done"
	AIFailed  = "failed" // nothing was sent, or the AI refused it
	AILost    = "lost"   // sent, but the result never arrived: the cost is the estimate
)

// AIMessage is one message of a request to an AI.
type AIMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// AIAnalysis is one request to an AI with everything about it.
type AIAnalysis struct {
	ID        int64  `json:"id"`
	AnomalyID int64  `json:"anomaly_id"`
	AlertID   int64  `json:"alert_id,omitempty"` // 0 for both: the review of everything
	Title     string `json:"title"`
	// Facts are the real values it was about, kept because the anomaly or alert itself may be deleted earlier.
	Facts     json.RawMessage `json:"facts"`
	Created   int64           `json:"created"`
	Started   int64           `json:"started,omitempty"`
	Finished  int64           `json:"finished,omitempty"`
	CreatedBy string          `json:"created_by"`
	State     string          `json:"state"`
	Model     string          `json:"model"`
	Messages  []AIMessage     `json:"messages"`
	// Names leads from the placeholders in the texts back to the real names; it never leaves the server.
	Names     map[string]string `json:"-"`
	MaxTokens int               `json:"max_tokens"`
	Estimate  float64           `json:"estimate"` // EUR, upper limit computed before sending
	// Cost in EUR. While CostEstimated it is the estimate, so that open requests count for the limit.
	Cost          float64 `json:"cost"`
	CostEstimated bool    `json:"cost_estimated"`
	Input         int     `json:"input"`
	Cached        int     `json:"cached"`    // part of Input
	Output        int     `json:"output"`    // with Reasoning
	Reasoning     int     `json:"reasoning"` // part of Output
	DurationMS    int64   `json:"duration_ms"`
	Answer        string  `json:"answer"` // as received, with placeholders
	Error         string  `json:"error,omitempty"`
	Request       string  `json:"request,omitempty"`  // body sent to the AI
	Response      string  `json:"response,omitempty"` // body received
}

const aiCols = "id, anomaly_id, alert_id, title, facts, created, started, finished, created_by, state, model, messages, names, max_tokens, estimate, cost, cost_estimated, input, cached, output, reasoning, duration_ms, answer, error, request, response"

func scanAI(row interface{ Scan(...any) error }) (a AIAnalysis, err error) {
	var facts, messages, names string
	if err = row.Scan(&a.ID, &a.AnomalyID, &a.AlertID, &a.Title, &facts, &a.Created, &a.Started, &a.Finished, &a.CreatedBy, &a.State, &a.Model, &messages, &names,
		&a.MaxTokens, &a.Estimate, &a.Cost, &a.CostEstimated, &a.Input, &a.Cached, &a.Output, &a.Reasoning, &a.DurationMS, &a.Answer, &a.Error, &a.Request, &a.Response); err != nil {
		return a, err
	}
	a.Facts = json.RawMessage(facts)
	return a, errors.Join(json.Unmarshal([]byte(messages), &a.Messages), json.Unmarshal([]byte(names), &a.Names))
}

// AddAIAnalysis stores a new request and returns its ID.
func (s *Store) AddAIAnalysis(a AIAnalysis) (int64, error) {
	messages, err := json.Marshal(a.Messages)
	if err != nil {
		return 0, err
	}
	names, err := json.Marshal(a.Names)
	if err != nil {
		return 0, err
	}
	res, err := s.db.Exec(`INSERT INTO ai_analyses (anomaly_id, alert_id, title, facts, created, started, finished, created_by, state, model, messages, names, max_tokens, estimate, cost,
		cost_estimated, input, cached, output, reasoning, duration_ms, answer, error, request, response) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		a.AnomalyID, a.AlertID, a.Title, string(a.Facts), a.Created, a.Started, a.Finished, a.CreatedBy, a.State, a.Model, string(messages), string(names), a.MaxTokens, a.Estimate, a.Cost,
		a.CostEstimated, a.Input, a.Cached, a.Output, a.Reasoning, a.DurationMS, a.Answer, a.Error, a.Request, a.Response)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// UpdateAIAnalysis stores the progress of a request; what was asked never changes.
func (s *Store) UpdateAIAnalysis(a AIAnalysis) error {
	return affected(s.db.Exec(`UPDATE ai_analyses SET started = ?, finished = ?, state = ?, cost = ?, cost_estimated = ?, input = ?, cached = ?, output = ?, reasoning = ?,
		duration_ms = ?, answer = ?, error = ?, request = ?, response = ? WHERE id = ?`,
		a.Started, a.Finished, a.State, a.Cost, a.CostEstimated, a.Input, a.Cached, a.Output, a.Reasoning, a.DurationMS, a.Answer, a.Error, a.Request, a.Response, a.ID))
}

func (s *Store) queryAI(where string, args ...any) ([]AIAnalysis, error) {
	rows, err := s.db.Query("SELECT "+aiCols+" FROM ai_analyses "+where, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AIAnalysis{}
	for rows.Next() {
		a, err := scanAI(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// AIAnalyses lists the requests newest first (before: only smaller IDs, 0 = all).
func (s *Store) AIAnalyses(before int64, limit int) ([]AIAnalysis, error) {
	if before > 0 {
		return s.queryAI("WHERE id < ? ORDER BY id DESC LIMIT ?", before, limit)
	}
	return s.queryAI("ORDER BY id DESC LIMIT ?", limit)
}

// AIReviews lists the requests about everything, newest first.
func (s *Store) AIReviews(limit int) ([]AIAnalysis, error) {
	return s.queryAI("WHERE anomaly_id = 0 AND alert_id = 0 ORDER BY id DESC LIMIT ?", limit)
}

// OpenAIAnalyses lists the requests without a result, oldest first.
func (s *Store) OpenAIAnalyses() ([]AIAnalysis, error) {
	return s.queryAI("WHERE state IN (?, ?) ORDER BY id", AIQueued, AIRunning)
}

// LastAIAnalyses returns the latest request about each anomaly since from.
func (s *Store) LastAIAnalyses(from int64) (map[int64]AIAnalysis, error) {
	list, err := s.queryAI("WHERE created >= ? AND anomaly_id > 0 ORDER BY id", from)
	out := make(map[int64]AIAnalysis, len(list))
	for _, a := range list {
		out[a.AnomalyID] = a
	}
	return out, err
}

// AlertAIAnalyses returns the latest request about each of the alerts.
func (s *Store) AlertAIAnalyses(ids []int64) (map[int64]AIAnalysis, error) {
	out := map[int64]AIAnalysis{}
	for part := range slices.Chunk(ids, 500) {
		args := make([]any, len(part))
		for i, id := range part {
			args[i] = id
		}
		list, err := s.queryAI("WHERE alert_id IN (?"+strings.Repeat(", ?", len(part)-1)+") ORDER BY id", args...)
		if err != nil {
			return nil, err
		}
		for _, a := range list {
			if a.AlertID > 0 {
				out[a.AlertID] = a
			}
		}
	}
	return out, nil
}

// AIAnalysis returns one request (ErrNotFound when unknown).
func (s *Store) AIAnalysis(id int64) (AIAnalysis, error) {
	a, err := scanAI(s.db.QueryRow("SELECT "+aiCols+" FROM ai_analyses WHERE id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		return a, ErrNotFound
	}
	return a, err
}

// AISum is what the requests of a period used.
type AISum struct {
	Requests int     `json:"requests"`
	Input    int64   `json:"input"`
	Cached   int64   `json:"cached"`
	Output   int64   `json:"output"`
	Cost     float64 `json:"cost"` // EUR, open and lost requests with their estimate
}

// AISum adds up the requests created since from.
func (s *Store) AISum(from int64) (x AISum, err error) {
	err = s.db.QueryRow("SELECT COUNT(*), COALESCE(SUM(input), 0), COALESCE(SUM(cached), 0), COALESCE(SUM(output), 0), COALESCE(SUM(cost), 0) FROM ai_analyses WHERE created >= ?", from).
		Scan(&x.Requests, &x.Input, &x.Cached, &x.Output, &x.Cost)
	return x, err
}

// PruneAIAnalyses deletes requests older than the given time.
func (s *Store) PruneAIAnalyses(olderThan int64) error {
	_, err := s.db.Exec("DELETE FROM ai_analyses WHERE created < ?", olderThan)
	return err
}
