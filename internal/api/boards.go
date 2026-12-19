package api

import (
	"encoding/json"
	"errors"
	"net/http"

	"pk95monitoring/internal/core"
)

// Dashboards the users build themselves (core/boards.go).

func (s *Server) listBoards(w http.ResponseWriter, r *http.Request) {
	list, err := s.C.Boards()
	if err != nil {
		internalErr(w, "dashboards", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"dashboards": list})
}

// boardMetrics lists the metrics a tile can show.
func (s *Server) boardMetrics(w http.ResponseWriter, r *http.Request) {
	list, err := s.C.BoardMetrics()
	if err != nil {
		internalErr(w, "dashboard metrics", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"metrics": list})
}

// boardData answers the values of all tiles of a dashboard.
func (s *Server) boardData(w http.ResponseWriter, r *http.Request) {
	data, err := s.C.BoardData(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"tiles": data})
}

// previewTile answers the values of a tile that is not saved yet, for the editor
// (GET /api/dashboards/preview?tile=<JSON of core.Tile>; a GET, as it changes nothing).
func (s *Server) previewTile(w http.ResponseWriter, r *http.Request) {
	var t core.Tile
	if err := json.Unmarshal([]byte(r.URL.Query().Get("tile")), &t); err != nil {
		writeErr(w, http.StatusBadRequest, "Ungültige Kachel.")
		return
	}
	data, errs, err := s.C.PreviewTile(t)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		internalErr(w, "dashboard preview", err)
		return
	}
	writeJSON(w, http.StatusOK, data)
}

// saveBoard creates (POST) or updates (PUT /{id}) a dashboard.
func (s *Server) saveBoard(w http.ResponseWriter, r *http.Request) {
	var b core.Board
	if !decode(w, r, &b) {
		return
	}
	b.ID = r.PathValue("id")
	saved, errs, err := s.C.SaveBoard(b)
	if fieldErrs(w, errs) {
		return
	}
	if errors.Is(err, core.ErrBoardChanged) {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, saved)
}

func (s *Server) deleteBoard(w http.ResponseWriter, r *http.Request) {
	if err := s.C.DeleteBoard(r.PathValue("id")); err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
