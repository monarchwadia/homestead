# Homestead screens

## The tray

The Homestead window, opened on start. It always shows six system cards — New
app, Import app, Connect helper, Help, Archives, and Privacy — and a card for
each application. New app asks for a name; Import app creates a new application
from an `.egg` file. An application card shows tags for the capabilities it
declares (a filled dot means allowed), opens that application, and offers edit,
publish, export, archive, and Permissions. Publish uses the saved geekandrobot
sign-in. The first publish offers Public, Private link, and Private only.
Update replaces the live version at the same URL and keeps its visibility.
Publish opens the sign-in sheet if signed out or the sign-in has expired.
Below the local cards, a Published section lists the signed-in account's own
published apps with Open, Copy link, Permissions, and Delete, matching the
website's list; signed out it asks the human to sign in. Permissions opens the
app's declared capabilities with Reset and an Allowed/Off toggle, saved for the
signed-in account.
Import app opens a sheet to choose an `.egg` file or paste an app link from the
site, and Homestead also imports an `.egg` opened from the operating system and
the site's one-click Open in Homestead handoff. Archives lists archived apps and restores
them. Connect helper shows the MCP endpoint and its port. The header shows the
account — Sign in when signed out, or the username when signed in, which opens
an account sheet with Sign out. The sign-in sheet offers Create account, which
opens a Create account sheet with the site's signup notice and Sign up button
and signs the human in on success — and a recording chip appears while any app is
capturing and opens Privacy. The tray is never empty.

Spec: `splash.drift.md#launch_menu`, `#account_control`, `#publish_sheet`,
`#published_apps`, `#published_permissions`, `#capability_tags`,
`#privacy_dashboard`.

## Application window

The top bar shows “← Homestead”, the app name, and a Recording badge while
it captures. Edit with AI opens a guide with the local MCP address and a
copyable starter prompt. Permissions and Developer tools are under More actions.
Below the bar is the app's own page inside a sandboxed frame.

Spec: `manage-apps.drift.md#desktop_first_edit`, `sandbox.drift.md#recording_indicator`, `#capture_iframe`.

## Website

geekandrobot.com is a public blog; `/make` is the Homestead making and publishing
publish page. `/a/<id>` is the full web app page. Its bar shows Edit this app
for the owner and Remix this app for everyone else. Both open a guide with
Open in Homestead, install and edit instructions, a copyable app link, and a
Download .egg link. Permissions is under More actions. Signed-in viewers get the same permission
rows and four choices as desktop; signed-out viewers get visit-only choices with
a warning that they are not saved. Every declared capability is resolved in a
preflight sheet before the app loads. The app `description` from `homestead.json`
appears on cards as context.

## Permissions sheet

Opened from Permissions in an app card's menu or the app bar's key button. It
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
visitors get visit-only allow/deny with a sign-in explanation.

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
