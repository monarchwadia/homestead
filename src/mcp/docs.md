# Homestead screens

## The tray

The Homestead window, opened on start. It always shows five system cards — New
app, Import app, Connect helper, Help, and Archives — and a card for each
application. New app asks for a name; Import app creates a new application from
an `.egg` file. An application card opens that application; its pencil opens the
card editor, its export arrow writes the app as an `.egg` file, and its box
archives it. Archives lists archived apps and restores them. Connect helper
shows the MCP endpoint and its port. The tray is never empty.

## Application window

The window for one application. A bar at the top shows "← Homestead", the app's
name, a "Sandboxed" badge, and a Permissions button. Below the bar is the
application's own page, inside a sandboxed frame.

## Confirmation dialog

A dialog Homestead draws over the application, outside the sandbox. It has a
title, a message, and OK and Cancel. It appears when an action is gated or when
the app calls `homestead.confirm`. Only one is open at a time.

## broken :-)

The screen an application shows when Homestead cannot read its code or when its
saved data does not match. It names the reason and asks the user to have the
agent fix the application.
