package api

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"pk95monitoring/internal/core"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// Screens show dashboards on a TV, e.g. with a Raspberry Pi, without an account. The page is
// /screen#<token>: the secret stands behind the #, so browsers send it neither in the request
// line nor as a referrer and it does not end up in logs. web/dashboards.js sends it as a bearer token.
// It opens only the two routes below, and of the data only the dashboards chosen for it.

const maxScreens = 50

// screen requires the secret of a screen's link.
func (s *Server) screen(next func(http.ResponseWriter, *http.Request, store.Screen)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.allow("screen:"+s.limitKey(r), time.Now()) {
			w.Header().Set("Retry-After", "60")
			writeErr(w, http.StatusTooManyRequests, "Zu viele Anfragen. Bitte eine Minute warten.")
			return
		}
		tok := bearer(r)
		if tok == "" {
			writeErr(w, http.StatusUnauthorized, "Der Link ist unvollständig.")
			return
		}
		sc, err := s.auths.CheckScreen(tok)
		if errors.Is(err, store.ErrNotFound) {
			writeErr(w, http.StatusUnauthorized, "Dieser Link gilt nicht (mehr).")
			return
		}
		if err != nil {
			internalErr(w, "screen", err)
			return
		}
		next(w, r, sc)
	})
}

type screenOut struct {
	Name     string       `json:"name"`
	Instance string       `json:"instance"`
	Version  string       `json:"version"` // the page reloads itself after an update
	Seconds  int          `json:"seconds"`
	Theme    string       `json:"theme"`
	Boards   []core.Board `json:"boards"`
	Crit     int          `json:"crit"` // open alerts nobody has acknowledged
	Warn     int          `json:"warn"`
}

// screenConfig answers what the screen shows, without the values.
func (s *Server) screenConfig(w http.ResponseWriter, r *http.Request, sc store.Screen) {
	out := screenOut{Name: sc.Name, Instance: s.C.InstanceName(), Version: s.C.Opt.Version, Seconds: sc.Seconds, Theme: sc.Theme, Boards: []core.Board{}}
	for _, id := range sc.Boards {
		b, err := s.C.Board(id)
		if errors.Is(err, store.ErrNotFound) {
			continue // deleted since
		}
		if err != nil {
			internalErr(w, "screen", err)
			return
		}
		out.Boards = append(out.Boards, b)
	}
	alerts, err := s.C.St.ActiveAlerts()
	if err != nil {
		internalErr(w, "screen", err)
		return
	}
	for _, a := range alerts {
		switch {
		case a.AckedBy != "":
		case a.Severity == model.StateCrit:
			out.Crit++
		default:
			out.Warn++
		}
	}
	writeJSON(w, http.StatusOK, out)
}

// screenData answers the values of one of its dashboards.
func (s *Server) screenData(w http.ResponseWriter, r *http.Request, sc store.Screen) {
	if !slices.Contains(sc.Boards, r.PathValue("id")) {
		writeErr(w, http.StatusNotFound, "Nicht gefunden.")
		return
	}
	s.boardData(w, r)
}

// ---- management (administrators) ----

// screenReply answers the list; with a new token also the link, the only time it is shown.
func (s *Server) screenReply(w http.ResponseWriter, token string) {
	list, err := s.C.St.Screens()
	if err != nil {
		internalErr(w, "screens", err)
		return
	}
	out := map[string]any{"screens": list}
	if token != "" {
		out["path"] = "/screen#" + token
		out["base"] = s.C.PublicURL()
		if s.Opt.Pinned {
			out["pin"] = s.Opt.PubKeyPin // for the browser of the TV, which does not know our own certificate
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) listScreens(w http.ResponseWriter, r *http.Request) { s.screenReply(w, "") }

// screenFromPath finds the screen of the route.
func (s *Server) screenFromPath(w http.ResponseWriter, r *http.Request) (store.Screen, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Nicht gefunden.")
		return store.Screen{}, false
	}
	sc, err := s.C.St.Screen(id)
	if err != nil {
		fail(w, err)
		return sc, false
	}
	return sc, true
}

func (s *Server) screenEvent(r *http.Request, name, what string) {
	s.C.Event("info", "System", "Fernseher „"+name+"“ "+what, "Von "+currentUser(r).Username+".", nil, false)
}

// saveScreen creates (POST) or changes (PUT /{id}) a screen: {name, boards, seconds, theme}.
func (s *Server) saveScreen(w http.ResponseWriter, r *http.Request) {
	var sc store.Screen
	if r.Method == http.MethodPut {
		old, ok := s.screenFromPath(w, r)
		if !ok {
			return
		}
		sc.ID = old.ID
	}
	var in struct {
		Name    string   `json:"name"`
		Boards  []string `json:"boards"`
		Seconds int      `json:"seconds"`
		Theme   string   `json:"theme"`
	}
	if !decode(w, r, &in) {
		return
	}
	sc.Name, sc.Boards, sc.Seconds, sc.Theme = strings.TrimSpace(in.Name), in.Boards, in.Seconds, in.Theme
	errs := map[string]string{}
	if sc.Name == "" || len([]rune(sc.Name)) > 64 {
		errs["name"] = "Name mit 1 bis 64 Zeichen angeben."
	}
	if sc.Seconds < 10 || sc.Seconds > 3600 {
		errs["seconds"] = "10 bis 3600 Sekunden."
	}
	if sc.Theme != "dark" && sc.Theme != "light" {
		errs["theme"] = "Erscheinungsbild wählen."
	}
	if len(sc.Boards) == 0 || len(sc.Boards) > 20 {
		errs["boards"] = "1 bis 20 Dashboards wählen."
	}
	for i, id := range sc.Boards {
		if _, err := s.C.Board(id); err != nil || slices.Contains(sc.Boards[:i], id) {
			errs["boards"] = "Ein gewähltes Dashboard gibt es nicht mehr. Bitte die Seite neu laden."
			break
		}
	}
	if sc.ID == 0 {
		list, err := s.C.St.Screens()
		if err != nil {
			internalErr(w, "save screen", err)
			return
		}
		if len(list) >= maxScreens {
			errs["name"] = "Höchstens " + strconv.Itoa(maxScreens) + " Fernseher."
		}
	}
	if fieldErrs(w, errs) {
		return
	}
	var (
		tok string
		err error
	)
	what := "geändert"
	if sc.ID == 0 {
		what = "eingerichtet"
		tok, sc, err = s.C.St.CreateScreen(sc)
	} else {
		err = s.C.St.SaveScreen(sc)
	}
	if err != nil {
		fail(w, err)
		return
	}
	s.screenEvent(r, sc.Name, what)
	s.screenReply(w, tok)
}

// rotateScreen replaces the link of a screen.
func (s *Server) rotateScreen(w http.ResponseWriter, r *http.Request) {
	sc, ok := s.screenFromPath(w, r)
	if !ok {
		return
	}
	tok, err := s.C.St.RotateScreen(sc.ID)
	if err != nil {
		fail(w, err)
		return
	}
	s.screenEvent(r, sc.Name, "hat einen neuen Link")
	s.screenReply(w, tok)
}

func (s *Server) deleteScreen(w http.ResponseWriter, r *http.Request) {
	sc, ok := s.screenFromPath(w, r)
	if !ok {
		return
	}
	if err := s.C.St.DeleteScreen(sc.ID); err != nil {
		fail(w, err)
		return
	}
	s.screenEvent(r, sc.Name, "entfernt")
	s.screenReply(w, "")
}
