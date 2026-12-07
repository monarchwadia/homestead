# Homestead screens

## The tray

The Homestead window. It always shows four system cards — New app, Connect
helper, Help, and Archives — and a card for each application. An application
card opens that application; its pencil opens the card editor and its box
archives it. Archives lists archived apps and restores them. The tray is never
empty.

## Launch menu

The splash window Homestead opens on start. It offers New, Open, and
Connect-an-agent. New asks for a name and creates an application. Open lists the
existing applications and opens the one the user chooses. The agent panel shows
the MCP endpoint and its port.

## Application window

The window for one application. A bar at the top shows "← Homestead", the app's
name, and a "Sandboxed" badge. Below the bar is the application's own page,
inside a sandboxed frame.

## Confirmation dialog

A dialog Homestead draws over the application, outside the sandbox. It has a
title, a message, and OK and Cancel. It appears when an action is gated or when
the app calls `homestead.confirm`. Only one is open at a time.

## broken :-)

The screen an application shows when Homestead cannot read its code or when its
saved data does not match. It names the reason and asks the user to have the
agent fix the application.
