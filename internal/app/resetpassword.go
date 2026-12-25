package app

import (
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"pk95monitoring/internal/api"
	"pk95monitoring/internal/backup"
	"pk95monitoring/internal/store"
)

// ResetCommand is the subcommand of the server binary that gives an account a new password. Whoever
// may run it on the Docker host can read the database anyway, so it asks for nothing.
const ResetCommand = "reset-password"

const resetUsage = `Aufruf: pk95monitoring reset-password [--reset-2fa] <Benutzername>

Setzt für das Konto ein neues, zufälliges Passwort und zeigt es einmal an. Alle Sitzungen des Kontos
enden. Der Server darf dabei laufen.

  --reset-2fa   schaltet zusätzlich die Zwei-Faktor-Anmeldung des Kontos ab
`

// ResetPassword runs the subcommand with the arguments after its name.
func ResetPassword(dataDir string, args []string, out io.Writer) error {
	name, reset2FA := "", false
	for _, a := range args {
		switch {
		case a == "--reset-2fa":
			reset2FA = true
		case a == "-h" || a == "--help":
			fmt.Fprint(out, resetUsage)
			return nil
		case strings.HasPrefix(a, "-"):
			return fmt.Errorf("unbekannte Option %s\n\n%s", a, resetUsage)
		case name != "":
			return fmt.Errorf("nur einen Benutzernamen angeben\n\n%s", resetUsage)
		default:
			name = strings.TrimSpace(a)
		}
	}
	path := filepath.Join(dataDir, backup.DBFile)
	if _, err := os.Stat(path); err != nil { // Open would create an empty database
		return fmt.Errorf("keine Datenbank in %s gefunden: %w", dataDir, err)
	}
	st, err := store.Open(path)
	if err != nil {
		return err
	}
	defer st.Close()
	users, err := st.Users()
	if err != nil {
		return err
	}
	if len(users) == 0 {
		return errors.New("es gibt noch kein Konto: Die Einrichtung im Browser öffnen, der Einrichtungscode steht im Protokoll des Servers")
	}
	if name == "" {
		fmt.Fprint(out, resetUsage, "\nVorhandene Konten:\n")
		for _, u := range users {
			fmt.Fprintf(out, "  %s (%s)\n", u.Username, roleText(u.Role))
		}
		return nil
	}
	u, err := st.UserByName(name)
	if errors.Is(err, store.ErrNotFound) {
		return fmt.Errorf("kein Konto mit dem Namen %q; ohne Namen aufgerufen, zeigt der Befehl alle Konten", name)
	}
	if err != nil {
		return err
	}

	pw := randomPassword()
	hash, err := api.HashPassword(pw)
	if err != nil {
		return err
	}
	if err := st.SetPassword(u.ID, "", hash, ""); err != nil {
		return err
	}
	body := "Konto „" + u.Username + "“, mit dem Befehl " + ResetCommand + " auf dem Server. Alle Sitzungen des Kontos wurden beendet."
	fmt.Fprintf(out, "Neues Passwort für %s: %s\n\n", u.Username, pw)
	fmt.Fprintln(out, "Es wird nur dieses eine Mal angezeigt. Ändere es nach dem Anmelden unter Einstellungen → Mein Konto.")
	switch {
	case u.TOTP != "" && reset2FA:
		if err := st.DeleteTOTP(u.ID, true); err != nil {
			return fmt.Errorf("das Passwort ist gesetzt, die Zwei-Faktor-Anmeldung ließ sich nicht abschalten: %w", err)
		}
		body += " Die Zwei-Faktor-Anmeldung wurde abgeschaltet."
		fmt.Fprintln(out, "Die Zwei-Faktor-Anmeldung ist abgeschaltet. Richte sie danach neu ein.")
	case u.TOTP != "":
		fmt.Fprintln(out, "Der Code der Zwei-Faktor-Anmeldung wird weiter verlangt. Ist er verloren, den Befehl mit --reset-2fa wiederholen.")
	case reset2FA:
		fmt.Fprintln(out, "Eine Zwei-Faktor-Anmeldung war nicht eingerichtet.")
	}
	fmt.Fprintln(out, "Nach zehn Fehlversuchen nimmt der Server von derselben Adresse bis zu 15 Minuten lang keine Anmeldung an.")
	if _, err := st.AddEvent(store.Event{Severity: "warning", Source: "System", Title: "Passwort zurückgesetzt", Body: body}); err != nil {
		return fmt.Errorf("das Passwort ist gesetzt, der Eintrag unter Ereignisse fehlt: %w", err)
	}
	return nil
}

func roleText(role string) string {
	switch role {
	case store.RoleAdmin:
		return "Administrator"
	case store.RoleOperator:
		return "Bediener"
	}
	return "Nur lesen"
}

// randomPassword has about 98 bits, in groups that can be typed: no characters that look alike.
func randomPassword() string {
	const chars = "abcdefghjkmnpqrstuvwxyz23456789" // 31
	b := make([]byte, 0, 24)
	buf := make([]byte, 1)
	for n := 0; n < 20; {
		_, _ = rand.Read(buf) // never fails (crypto/rand)
		if int(buf[0]) >= 256/len(chars)*len(chars) {
			continue // no bias
		}
		if n > 0 && n%5 == 0 {
			b = append(b, '-')
		}
		b = append(b, chars[int(buf[0])%len(chars)])
		n++
	}
	return string(b)
}
