//go:build ui && !windows

package main

import gevent "gioui.org/io/event"

// Windows dışında pencereye ayrıca dokunulmaz.
func (u *ui) view(gevent.Event) {}
