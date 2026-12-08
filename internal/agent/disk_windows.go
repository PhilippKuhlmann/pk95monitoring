package agent

import (
	"encoding/binary"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	ioctlStorageQueryProperty = 0x2D1400 // IOCTL_STORAGE_QUERY_PROPERTY
	busTypeUSB                = 7        // STORAGE_BUS_TYPE BusTypeUsb
)

// storagePropertyQuery is STORAGE_PROPERTY_QUERY for StorageDeviceProperty (0), the
// standard query (0).
type storagePropertyQuery struct {
	PropertyID, QueryType uint32
	Additional            [4]byte
}

// diskRemovable tells whether a drive letter is a removable medium: "USB" for a disk on a
// USB bus (external disks report themselves as fixed drives), "ja" for a removable drive (SD
// card), "" else and for volume mount folders.
func diskRemovable(_, mount string) string {
	if len(mount) != 2 || mount[1] != ':' {
		return ""
	}
	out := ""
	if root, err := windows.UTF16PtrFromString(mount + `\`); err == nil && windows.GetDriveType(root) == windows.DRIVE_REMOVABLE {
		out = "ja"
	}
	path, err := windows.UTF16PtrFromString(`\\.\` + mount)
	if err != nil {
		return out
	}
	// no access rights needed for the device descriptor
	h, err := windows.CreateFile(path, 0, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE, nil, windows.OPEN_EXISTING, 0, 0)
	if err != nil {
		return out
	}
	defer windows.CloseHandle(h)
	q := storagePropertyQuery{}
	var buf [512]byte
	var n uint32
	if err := windows.DeviceIoControl(h, ioctlStorageQueryProperty, (*byte)(unsafe.Pointer(&q)), uint32(unsafe.Sizeof(q)),
		&buf[0], uint32(len(buf)), &n, nil); err != nil || n < 32 {
		return out
	}
	// STORAGE_DEVICE_DESCRIPTOR: RemovableMedia at byte 10, BusType at 28
	if binary.LittleEndian.Uint32(buf[28:32]) == busTypeUSB {
		return "USB"
	}
	if buf[10] != 0 {
		return "ja"
	}
	return out
}
