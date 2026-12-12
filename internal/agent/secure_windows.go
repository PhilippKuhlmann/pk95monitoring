package agent

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"golang.org/x/sys/windows"
)

// configDirSDDL grants full access to SYSTEM and the Administrators only, without inheriting
// from the parent: below %ProgramData% every local user could otherwise read the token in
// agent.json (Go ignores Unix permission bits on Windows). There is no entry for the owner: a
// standard user who created the folder before the installation must not keep any rights.
const configDirSDDL = "O:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)"

// secureDir restricts the config directory and everything in it. Below %ProgramData% a
// standard user may create the folder (and files in it) before the agent is installed and
// would then be its owner; so the owner becomes the Administrators group, entries get the
// same ACL, and links (junctions, symbolic links) are refused instead of followed.
func secureDir(dir string) error {
	sd, err := windows.SecurityDescriptorFromString(configDirSDDL)
	if err != nil {
		return err
	}
	dacl, _, err := sd.DACL()
	if err != nil {
		return err
	}
	owner, _, err := sd.Owner()
	if err != nil {
		return err
	}
	if err := noReparsePoint(dir); err != nil {
		return err
	}
	apply := func(path string) error {
		info := windows.SECURITY_INFORMATION(windows.DACL_SECURITY_INFORMATION | windows.PROTECTED_DACL_SECURITY_INFORMATION)
		newOwner := (*windows.SID)(nil)
		if !trustedOwner(path) {
			info |= windows.OWNER_SECURITY_INFORMATION
			newOwner = owner
		}
		err := windows.SetNamedSecurityInfo(path, windows.SE_FILE_OBJECT, info, newOwner, nil, dacl, nil)
		if err != nil {
			return fmt.Errorf("Zugriffsrechte für %s: %w", path, err)
		}
		return nil
	}
	if err := apply(dir); err != nil {
		return err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, e := range entries {
		p := filepath.Join(dir, e.Name())
		if err := noReparsePoint(p); err != nil {
			return err
		}
		if err := apply(p); err != nil {
			return err
		}
	}
	return nil
}

// trustedOwner: SYSTEM or the Administrators group own the path already (the usual case
// after an installation); the owner is then left as it is.
func trustedOwner(path string) bool {
	sd, err := windows.GetNamedSecurityInfo(path, windows.SE_FILE_OBJECT, windows.OWNER_SECURITY_INFORMATION)
	if err != nil {
		return false
	}
	o, _, err := sd.Owner()
	if err != nil || o == nil {
		return false
	}
	return o.IsWellKnown(windows.WinLocalSystemSid) || o.IsWellKnown(windows.WinBuiltinAdministratorsSid)
}

// noReparsePoint fails for a junction, symbolic link or other reparse point: the ACL and the
// config would otherwise be written to wherever it points.
func noReparsePoint(path string) error {
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	attrs, err := windows.GetFileAttributes(p)
	if err != nil {
		if errors.Is(err, windows.ERROR_FILE_NOT_FOUND) || errors.Is(err, windows.ERROR_PATH_NOT_FOUND) {
			return nil
		}
		return fmt.Errorf("%s: %w", path, err)
	}
	if attrs&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
		return fmt.Errorf("%s ist ein Verweis (Junction oder symbolischer Link) – bitte entfernen und die Installation wiederholen", path)
	}
	return nil
}
