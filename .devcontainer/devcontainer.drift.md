# devcontainer

Development container configuration for Homestead. The Dev Containers
extension builds and runs this environment; nothing here ships in the
packaged app.

## clipboard_osc52

The `desktop-lite` feature sets `DISPLAY=:1`, so a clipboard write from a
process in the container lands on the container's TigerVNC X server, not the
Windows host. `remoteEnv` sets `PI_CLIPBOARD_OSC52=1` so a copy in pi also
emits an OSC 52 escape sequence. The VS Code integrated terminal forwards that
sequence to the client, which writes the text to the Windows clipboard.
