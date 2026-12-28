# Homestead screens

## The tray

The Homestead window, opened on start. It always shows six system cards — New
app, Import app, Connect helper, Help, Archives, and Privacy — and a card for
each application. New app asks for a name; Import app creates a new application
from an `.egg` file. An application card shows tags for the capabilities it
declares (a filled dot means allowed), opens that application, and offers edit,
publish, export, archive, and Permissions. Publish signs in to
geekandrobot.com and updates the existing published copy in place when there is
one; otherwise it creates a new URL. Import also handles an `.egg` opened from
the operating system. Archives lists archived apps and restores
them. Connect helper shows the MCP endpoint and its port. A recording chip in
the header appears while any app is capturing and opens Privacy. The tray is
never empty.

Spec: `splash.drift.md#launch_menu`, `#capability_tags`, `#privacy_dashboard`.

## Application window

The window for one application. A bar at the top shows "← Homestead", the app's
name, a "Sandboxed" badge, a Recording badge while it captures, a Permissions
button, and developer tools. Below the bar is the application's own page, inside
a sandboxed frame.

Spec: `sandbox.drift.md#recording_indicator`, `#capture_iframe`.

## Website and embeds

`/a/<id>` is the full web app page. Signed-in viewers get the same permission
rows and four choices as desktop; signed-out viewers get visit-only choices with
a warning that they are not saved. Every declared capability is resolved in a
preflight sheet before the app loads. Embeds at `/embed/<id>` are play-only:
if an app declares any capability, the embed shows a full-page notice instead of
loading it. The app `description` from `homestead.json` appears on cards and
fallbacks as context.

## Permissions sheet

Opened from an app card's Permissions control or the app bar's key button. It
lists every capability the app declares, has granted, or has denied, each with
an On/Off switch and Reset. Reset clears both the grant and the denial back to
unasked. It notes that grants apply to this machine only and are not exported
with the app.

Spec: `splash.drift.md#permissions_sheet`, `sandbox.drift.md#capability_registry`.

## Privacy

A platform-wide view grouped by capability: each app that declares or holds it,
an On/Off switch, and Stop for an app that is recording now. The tray header's
recording chip opens it.

Spec: `splash.drift.md#privacy_dashboard`.

## Permission prompt

A launcher modal naming the app and what it wants to do, with four choices:
"Allow once", "Always allow", "Deny once", and "Never allow". The prompt cannot
be dismissed. Allow once is temporary for that app window; Always allow is
saved; Deny once is not recorded; Never allow is a permanent denial until the
human turns it back on in Permissions. The app cannot answer its own prompt.
When an app declares capabilities, a preflight prompt opens before the app frame
loads. The website uses the same four choices for signed-in users; signed-out
visitors get visit-only allow/deny with a sign-in explanation, and apps with
declared capabilities are blocked in embeds.

Spec: `sandbox.drift.md#capability_consent`, `sandbox.connect_declaration`,
`sandbox.connect_policy`.

## Source picker

When a granted app starts capture, the launcher shows screens and windows with
thumbnails. Picking one shares it; Cancel or Escape shares nothing. Only one
picker is shown at a time.

Spec: `sandbox.drift.md#capture_source`.

## Confirmation dialog

A dialog Homestead draws over the application, outside the sandbox. It has a
title, a message, and OK and Cancel. It appears when an action is gated or when
the app calls `homestead.confirm`. Only one is open at a time.

Spec: `sandbox.drift.md#confirmation`.

## broken :-)

The screen an application shows when Homestead cannot read its code or when its
saved data does not match. It names the reason and asks the user to have the
agent fix the application.

Spec: `store.drift.md#broken`.
