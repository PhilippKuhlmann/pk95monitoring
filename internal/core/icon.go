package core

import (
	"slices"

	"pk95monitoring/internal/collect/snmp"
	"pk95monitoring/internal/model"
)

// Symbols of devices (model.Device.Icon). The UI has a drawing and a German name for each of them
// (SYMBOLS in web/checks.js); a new one belongs into both.
const (
	IconServer   = "server"
	IconComputer = "computer"
	IconLaptop   = "laptop"
	IconSwitch   = "switch"
	IconWiFi     = "wifi"
	IconFirewall = "firewall"
	IconNetwork  = "network"
	IconPrinter  = "printer"
	IconNAS      = "nas"
	IconBackup   = "backup"
	IconDatabase = "database"
	IconUPS      = "ups"
	IconHardware = "hardware"
	IconCamera   = "camera"
	IconPhone    = "phone"
	IconScreen   = "screen"
	IconCloud    = "cloud"
	IconWebsite  = "website"
	IconApps     = "apps"
	IconOther    = "other"
)

var deviceIcons = []string{IconServer, IconComputer, IconLaptop, IconSwitch, IconWiFi, IconFirewall, IconNetwork, IconPrinter, IconNAS,
	IconBackup, IconDatabase, IconUPS, IconHardware, IconCamera, IconPhone, IconScreen, IconCloud, IconWebsite, IconApps, IconOther}

// typeIcons are the symbols of the device types; for SNMP the profile says more (profileIcons).
var typeIcons = map[string]string{
	model.TypeProxmox:  IconServer,
	model.TypeAgent:    IconComputer,
	model.TypeSNMP:     IconNetwork,
	model.TypeNUT:      IconUPS,
	model.TypeNet:      IconWebsite,
	model.TypeVeeam:    IconBackup,
	model.TypePBS:      IconBackup,
	model.TypeRedfish:  IconHardware,
	model.TypeM365:     IconApps,
	model.TypeUniFi:    IconNetwork,
	model.TypeOPNsense: IconFirewall,
}

var profileIcons = map[string]string{
	snmp.ProfileSwitch:      IconSwitch,
	snmp.ProfileUniFi:       IconSwitch,
	snmp.ProfileUPS:         IconUPS,
	snmp.ProfilePrinter:     IconPrinter,
	snmp.ProfileNAS:         IconNAS,
	snmp.ProfileSophos:      IconFirewall,
	snmp.ProfileSecurepoint: IconFirewall,
}

const badIcon = "Dieses Symbol gibt es nicht."

func validIcon(s string) bool { return s == "" || slices.Contains(deviceIcons, s) }

// iconOf returns the symbol of a device: the chosen one, for an attached device otherwise that of
// its parent, else the one worked out. kids are the devices attached to it. Caller holds c.mu.
func (c *Core) iconOf(d model.Device, kids map[string][]model.Device) string {
	if d.Icon != "" {
		return d.Icon
	}
	if p, ok := c.parentOf(d); ok {
		if p.Icon != "" {
			return p.Icon
		}
		d = p
	}
	return c.autoIcon(d, kids[d.ID])
}

// autoIcon works out the symbol from what is known about a device. Caller holds c.mu.
func (c *Core) autoIcon(d model.Device, kids []model.Device) string {
	if c.mapLayout.Places[d.ID] == PlaceRouter || c.mapPlace(d, kids, "") == PlaceRouter {
		return IconFirewall
	}
	if d.SNMP != nil {
		profile := d.SNMP.Profile
		if rt := c.rt[d.ID]; rt != nil && profileIcons[profile] == "" { // "auto": as detected
			if ck, ok := rt.check("snmp:system"); ok {
				profile = snmp.ProfileByName(ck.Facts["Profil"])
			}
		}
		if ic := profileIcons[profile]; ic != "" {
			return ic
		}
	}
	if ic := typeIcons[d.Type]; ic != "" {
		return ic
	}
	return IconOther
}

// DeviceIcon returns the symbol of a device and the one it has without a choice of its own.
func (c *Core) DeviceIcon(id string) (icon, auto string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	d, ok := c.devices[id]
	if !ok {
		return IconOther, IconOther
	}
	kids := c.childMap()
	icon = c.iconOf(d, kids)
	d.Icon = ""
	return icon, c.iconOf(d, kids)
}

// SetIcon sets the symbol of several devices ("" = work it out); errs has a message for an unknown
// one. It is only a picture: no poll, no event.
func (c *Core) SetIcon(ids []string, icon string) (n int, errs map[string]string, err error) {
	if !validIcon(icon) {
		return 0, map[string]string{"icon": badIcon}, nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.Now().Unix()
	for _, id := range ids {
		d, ok := c.devices[id]
		if !ok || d.Icon == icon {
			continue
		}
		d.Icon, d.Updated, d.Rev = icon, now, d.Rev+1
		if err := c.St.Put(KindDevice, id, d); err != nil {
			return n, nil, err
		}
		c.devices[id] = d.Clone()
		n++
	}
	return n, nil, nil
}
