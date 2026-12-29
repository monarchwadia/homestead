# splash

## launch_menu

When Homestead starts it opens the control plane: a tray of cards. Six system
cards are always present — New app, Import app, Connect helper, Help, Archives,
and Privacy — and each of the user's applications appears as a card. The tray is
never empty and there is no separate empty state. The system cards are fixed;
they cannot be edited.

Selecting an application card opens that application's window. Selecting New app
asks for a name and creates an application. Selecting Import app opens an import
sheet with Choose .egg file and an app link field. Choosing a file or pasting an
app link from the configured site creates a new application from the egg, then
reports success, or the reason it failed; an import from a link follows
[edit_app](../../manage-apps/manage-apps.drift.md#edit_app). The tray shows the app's version under the title. Each
application card has one visible `⋯` button at its top-right, labelled "More
actions". It opens a menu of labelled items: Permissions, Edit card, Publish to
site, Export .egg, and Archive. Choosing an item closes the menu and runs that
action. The button toggles the menu without opening the app. Only one card menu
is open at a time; a click outside closes the open menu, and Escape closes it and
returns focus to its button. Export .egg writes the app as one `.egg` file and reports
success, or the reason it failed.

## account_control

The tray header shows the account at its right: a "Sign in" button when signed
out, and the signed-in username when signed in. Choosing Sign in opens a sheet
with username and password fields and a Sign in button. The sheet reports a
failure in place and stays open; on success it closes and the header shows the
username. Choosing the signed-in username opens a sheet naming the account and
offering Sign out; signing out closes the sheet and the header shows Sign in.
The sign-in sheet also offers Create account, which opens a Create account sheet
following [account_access](../../manage-account/manage-account.drift.md#account_access).
It has username and password fields, the shared signup notice, a Sign up button,
and Cancel. The sheet reports a rejection in place and stays open; on success it
closes, signs the human in, and the header shows the username.

## publish_sheet

Publish to site in an app card's menu publishes that app to the site. When
signed in, it opens a sheet naming the account it publishes as, and asks the site
whether this account already published the app.

For a first publish the sheet offers the website's visibility choices, Public,
Private link, and Private only, defaulting to Public, with the website's publish
notice and a Publish button. For an app already published, the sheet is titled
Update, names the current visibility as text because an update keeps it, says it
replaces the live version, and has an Update button. On success the sheet closes,
copies the app's URL, and reports it. While checking the status, the button is
disabled. If the check fails, the button remains disabled and the sheet tells
the human how to try again.

When signed out, it opens the sign-in sheet instead and publishes nothing. When
the sign-in has expired, it opens the sign-in sheet with that reason, and the
header shows Sign in. Sign-in and publish failures show the reason alone,
without Electron's wrapper text.

## published_apps

Below the local app grid, the tray has a Published section. It lists the
signed-in maker's own published apps as cards, following
[own_published_apps](../../manage-apps/manage-apps.drift.md#own_published_apps).
Signed out it shows the heading and asks the human to sign in; signed in with
no apps it says "No published apps yet. Publish an app from its card menu."
The list refreshes after signing in or out, after publishing, and after a
delete.

## published_permissions

Permissions on a Published card opens a sheet using the
[published_permissions](../../manage-apps/manage-apps.drift.md#published_permissions)
contract. It has the same title, description, capability rows, declared origins,
Reset action, and Allowed/Off toggle as the website, and closes with Close.

## card_editor

Edit card in an application card's menu opens an editor for its title, emoji,
text color, fill color, and border color. The editor saves through the same
validation as the agent's `set_app_card` tool, and a rejection leaves the card
unchanged.

## capability_tags

Each application card shows a tag for every capability the app declares or has
been granted. A tag is a pill with a dot, the capability's icon, and its label,
so the human can read what an app may do without opening it. A granted
capability's dot is filled; a capability that is granted but not declared gets
an outline, so an undeclared grant stands out. A capability that is neither
declared nor granted has no tag.

## connection

The Connect helper card opens a panel that shows the agent instructions in full:
a plain-text message that tells an agent to configure itself with this server,
or, if it cannot, to tell the human how, followed by the `mcpServers` JSON for
the live endpoint. "Copy agent instructions" copies the whole message. The port
sits under Advanced.

The panel leads with a live indicator of the server's port state — attaching,
attached, unattached, or errored — and names the port, for example "Attached to
port 4320". It updates as the state changes, including while a new port is being
bound, so the human sees the port they are attached to.

## live_cards

The tray updates cards in place as they change, whether the human edits one or
the agent sets it, without rebuilding the tray. A color change eases over a short
transition.

## archives

The Archives card lists the archived applications, each with a Restore action.
An archived application is hidden from the tray; the human archives it from its
card and restores it here. Only the human archives or restores an application.

## help

The Help card opens a short guide to the four steps: connect, make, open, tell.

## permission_prompt

The launcher shows a capability prompt as a modal: the app's name, what it wants
to do, and four choices: Allow once, Always allow, Deny once, and Never allow.
Escape and clicking outside do not dismiss the prompt; the human must choose
one of the four options. Pressing Always allow or Never allow persists the
choice. Prompts are shown one at a time.

## source_picker

When an app starts capture, the launcher shows a modal of screens and windows
with thumbnails. Picking one shares it; Cancel or Escape shares nothing. Only
one picker is shown at a time.

## privacy_dashboard

The Privacy card opens a platform-wide view grouped by capability: the apps that
declare or hold it, an On/Off switch per app, and a Stop control for an app that
is recording now. The tray header shows a recording chip while any app is
recording; clicking it opens Privacy.

## permissions_sheet

Permissions in an application card's menu opens a sheet listing the
capabilities the app declares, has been granted, or has been denied, each with
an On/Off switch and Reset, or a message that none are declared. Reset clears
both the grant and the denial back to unasked. The app window's top bar has a Permissions button that opens
this same sheet for that app.
