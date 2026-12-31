package api

import (
	"errors"
	"net/http"

	"pk95monitoring/internal/core"
	"pk95monitoring/internal/graph"
)

// Signing in at Microsoft 365, to send mails with it (core/graphmail.go).

// graphFail answers with an error of signing in: Microsoft refused (502), or there is nothing to wait for (409).
func graphFail(w http.ResponseWriter, err error) {
	if e, ok := errors.AsType[*graph.Error](err); ok {
		writeErr(w, http.StatusBadGateway, e.Text)
		return
	}
	writeErr(w, http.StatusConflict, err.Error())
}

// graphSetup gets the code an administrator types in at Microsoft, to have the app made: {limited}.
func (s *Server) graphSetup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Limited bool `json:"limited"`
	}
	if !decode(w, r, &req) {
		return
	}
	code, err := s.C.GraphSetup(r.Context(), currentUser(r).ID, req.Limited)
	if err != nil {
		graphFail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, code)
}

// graphPerson gets the code a person types in, for an app of theirs: {graph_tenant, graph_client}.
func (s *Server) graphPerson(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Tenant string `json:"graph_tenant"`
		Client string `json:"graph_client"`
	}
	if !decode(w, r, &req) {
		return
	}
	errs, code, err := s.C.GraphPerson(r.Context(), currentUser(r).ID, req.Tenant, req.Client)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		graphFail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, code)
}

// graphAwait tells whether the code was typed in; once it is done with the notification settings as they are now.
func (s *Server) graphAwait(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	step, err := s.C.GraphAwait(r.Context(), u.ID, u.Username)
	if err != nil {
		graphFail(w, err)
		return
	}
	out := struct {
		core.GraphStep
		Notify *notifyOut `json:"notify,omitempty"`
	}{GraphStep: step}
	if step.Done {
		n := redactNotify(s.C.Settings().Notify)
		out.Notify = &n
	}
	writeJSON(w, http.StatusOK, out)
}

// graphLeave forgets the person who signed in.
func (s *Server) graphLeave(w http.ResponseWriter, r *http.Request) {
	if err := s.C.GraphLeave(currentUser(r).Username); err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"notify": redactNotify(s.C.Settings().Notify)})
}
