<!-- d~start(+welcome_readme, :main.welcome) -->
<img src="docs/icon.png" alt="Homestead's chicken mascot in sunglasses" width="88" />

# Homestead

Homestead is a friendly, local workspace where you build small apps with your own AI.

You tell your AI agent what you want. It builds the app, and Homestead runs it — all on your own computer. Nothing is sent away, and nothing leaves your machine unless you publish an app to geekandrobot.com.

Homestead works with any AI agent that speaks **MCP**, the connector language that lets an agent use outside tools. If your agent can connect to a local MCP server, it can build in Homestead.

## Install

Download the installer for your computer from the [latest release](https://github.com/monarchwadia/homestead/releases/latest). The builds are unsigned, so your computer warns you the first time — follow the steps for your system.

### Windows

Download: [Homestead-Setup.exe](https://github.com/monarchwadia/homestead/releases/latest/download/Homestead-Setup.exe)

Instructions: run the installer, then click **More info** and **Run anyway** the first time it opens.

### macOS (Apple Silicon)

Download: [Homestead-arm64.dmg](https://github.com/monarchwadia/homestead/releases/latest/download/Homestead-arm64.dmg)

Instructions: open the `.dmg` and drag **Homestead** into Applications. The first time, right-click the app and choose **Open**. If macOS still refuses, run:

```
xattr -dr com.apple.quarantine /Applications/Homestead.app
```

### Linux

Download: [Homestead.AppImage](https://github.com/monarchwadia/homestead/releases/latest/download/Homestead.AppImage)

Instructions: make it runnable, then run it:

```
chmod +x Homestead.AppImage
./Homestead.AppImage
```

![The Homestead tray: four buttons — New app, Connect helper, Help, and Archives — with your apps as cards below.](docs/tray.png)

## Apps you can build with your helper

A game, a tracker, a toy, a tool — if you can describe it, your helper can build it. Every app is just a small page, so almost anything fits. These are a few examples:

![A space trading game: a ship flying past a star, with a HUD and a system map.](docs/scifi.png)

![A garden game: a row of ripe lettuce in plots.](docs/garden.png)

![A kanban task tracker: To do, Doing, and Done columns with task cards.](docs/task-tracker.png)

## How to use it

1. Open Homestead and click **Connect helper**.
2. Copy the instructions and paste them into your AI app.
3. Click **New app** and give it a name.
4. Open the app and tell your helper what to build — for example, "Make me a plant watering tracker."

An app must be **open** for your agent to change it.

Everything Homestead makes stays on your machine as plain folders you can copy or share, unless you publish an app to geekandrobot.com.

## Your agent works inside the app

Your agent is more than a code writer. It works *inside* the app with you: it can press its buttons, fill in its data, and see the same screen you see. A game can take a turn; a tracker can log an entry — all from one chat.

Homestead also hands your agent its own guide and a map of every screen, so you never have to explain Homestead to it.

## Your apps are safe

Each app runs in its own little box. It cannot touch your files or your computer. It can reach the open internet, and that is all.

![A cheerful flat-cartoon homestead: a red barn, windmill, garden rows, a smiling sun, and a cool chicken in sunglasses.](docs/hero.png)
<!-- d~end(+welcome_readme) -->
