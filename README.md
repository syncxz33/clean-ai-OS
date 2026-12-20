# Your Personal OS

**An AI-only desktop "OS" for Windows, where Claude Code, Codex and Antigravity work together as one team.**

Each AI coding tool normally lives alone in its own terminal window, and you copy text between them by hand.
Your Personal OS puts them in one glass window over your wallpaper and lets them work together:

- **Hub**: group-chat rooms where the AIs read the same thread, answer each other, and hand off work with `@Claude`, `@Codex` or `@Antigravity`.
- **Terminal**: run several AI tools side by side in resizable split panes, and send text from one to another.
- **Brain**: one shared memory, stored as plain markdown files, that every AI can read and add to.

It uses the **official command-line tools and your own subscriptions** (Claude Pro/Max, ChatGPT Plus/Pro, Google).
There are **no API keys**, no proxies, no server, and nothing leaves your computer except what the AI tools themselves send.

![Home](docs/home.png)

---

## Contents

- [What's inside](#whats-inside)
- [Requirements](#requirements)
- [Install](#install)
- [First run: sign in to your AIs](#first-run-sign-in-to-your-ais)
- [Guide](#guide)
  - [Ask your AIs from Home](#ask-your-ais-from-home)
  - [Hub: let the AIs talk to each other](#hub-let-the-ais-talk-to-each-other)
  - [Terminal: several AIs on one screen](#terminal-several-ais-on-one-screen)
  - [Brain: shared memory](#brain-shared-memory)
  - [Workflows: a lead AI and a team](#workflows-a-lead-ai-and-a-team)
  - [Agents, Usage, Workspaces, Canvas](#agents-usage-workspaces-canvas)
  - [Settings](#settings)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Safety and privacy](#safety-and-privacy)
- [Where your data is stored](#where-your-data-is-stored)
- [Troubleshooting](#troubleshooting)
- [For developers](#for-developers)
- [License](#license)

---

## What's inside

| App | What it does |
|---|---|
| **Home** | Clock and greeting, an "Ask your AIs" box, one-click terminals, your Hub rooms, live terminals, recent memories, today's usage and recent workspaces |
| **Hub** | Group-chat rooms for you and your AIs. Each AI reads the whole room and the Brain, answers, and can hand off to another |
| **Terminal** | Tiled, resizable panes of real terminals: Claude Code, Codex, Antigravity and PowerShell |
| **Canvas** | Terminals as cards on a board you can pan and zoom |
| **Workflows** | Give a goal to a lead AI and a team. It plans the tasks, delegates them and reports back |
| **Brain** | Shared memory: your notes, AI memories, Hub room copies and terminal logs, with search, tags and a map |
| **Agents** | Map and cards of your custom Claude Code agents. Create and edit them, open one in a terminal, or add it to a room |
| **Usage** | Tokens and the API-equivalent value of your Claude Code and Codex use, read from their local logs |
| **Workspaces** | Your project folders, with buttons to start an AI or a Hub room in any of them |
| **Settings** | Wallpaper, glass, blur, accent colour, monitor, tools and accounts |

![Terminal](docs/terminal.png)

## Requirements

- **Windows 11** (the glass effect uses Windows' acrylic backdrop; Windows 10 runs it with a plainer background).
- **[Node.js](https://nodejs.org/) 20 or newer** and **[Git](https://git-scm.com/)**.
- At least one of these AI command-line tools, signed in with your own plan:

| AI | Install | Plan it uses |
|---|---|---|
| **Claude Code** | `irm https://claude.ai/install.ps1 \| iex` (PowerShell) | Claude Pro or Max |
| **Codex** | `npm install -g @openai/codex` | ChatGPT Plus or Pro |
| **Antigravity** (`agy`) | Install the Antigravity CLI from [antigravity.google](https://antigravity.google) | Your Google account |

You don't need all three. The app shows which ones it finds in **Settings > Tools**.

## Install

```powershell
git clone https://github.com/syncxz33/Your-Personal-OS.git
cd Your-Personal-OS
npm install
npm start
```

The window opens maximized on your second monitor if you have one (change it in **Settings > Monitor**).
There is no installer yet: start it with `npm start` from this folder whenever you want to use it.

## First run: sign in to your AIs

Each AI signs in once, inside its own terminal, the same way it does on its own:

1. Open **Terminal** (Ctrl+2) and click **Claude Code**. Type `/login` and choose your Claude account.
2. Click **Codex** and choose **Sign in with ChatGPT**.
3. Click **Antigravity** and sign in with Google if it asks.

Each tool may also ask you to trust the folder it starts in. **Settings > Accounts** has a sign-in button for each tool too.

Then set up two things in **Settings > Tools**:

- **Projects folder**: the folder that holds your projects (default `~\Projects`). Every folder inside it appears in **Workspaces**.
- **Your name** (optional): used in the Home greeting.
- **OS name** (optional): rename the OS to anything you like. It shows in the title bar, the sidebar and Settings > About.

## Guide

### Ask your AIs from Home

Type a task in **Ask your AIs** and press Enter. The app opens a Hub room with Claude, Codex and Antigravity and posts your
message. The tiles below it open a new terminal for one AI, or a new room for all of them.

### Hub: let the AIs talk to each other

![Hub](docs/hub.png)

1. Open **Hub** (Ctrl+6) and click **Start a room with all three**, or **New** for an empty room.
2. In the room header, choose:
   - **Participants**: Claude, Codex, Antigravity, or one of your Claude agents (each runs as its own participant).
   - **Folder**: the project the AIs work in.
   - **Mode**: **Everyone** (each AI answers in turn and reads the replies before it), **Lead** (only the first AI answers
     unless you mention others) or **@ only** (only the AIs you mention answer).
3. Write a message. Use `@Codex`, `@Claude`, `@Antigravity` or `@all` to talk to specific AIs.

The AIs hand work to each other the same way: when Claude writes "@Codex can you review this?", Codex takes the next turn.
A room stops after 6 AI turns per message so they can't loop forever; send another message to continue, or press **Stop**.

**Read-only by default.** The AIs can read the folder but not change it. Turn on **Allow edits** in the room header when you
want them to write code. It turns itself off when you change the folder.

Each message has buttons to copy it, save it to the Brain, or paste it into a running AI terminal.

### Terminal: several AIs on one screen

- Click **New pane** or one of the big tiles to start Claude Code, Codex, Antigravity or PowerShell in a folder.
- Use the toolbar layouts (1, 2 columns, 3 columns, 2x2), or split the focused pane with **Ctrl+Shift+D** (right) and
  **Ctrl+Shift+E** (down).
- Drag a divider to resize. Double-click a divider to make the panes equal.
- **Send** in a pane header sends the selected text (or the last 40 lines) to another pane, or into a Hub room.
- Maximize a pane with **Ctrl+Shift+Enter**. Closing a running AI asks you to press close twice.

The output of every AI terminal is also saved as plain text in the Brain, so the other AIs can read what it did.

### Brain: shared memory

The Brain is a folder of markdown files at `~\.synxmzos\brain\` that every AI can read:

- `memory\`: memories. Write them in the **Brain** app, save a Hub message, or let an AI save one: any line in its reply that
  starts with `REMEMBER:` is stored (up to 5 per reply).
- `rooms\`: a copy of every Hub room.
- `terminals\`: the latest output of each AI terminal.

In the Brain app you can search everything, filter by type or tag, pin important memories (pinned ones go to every AI turn),
edit or delete memories, and see how they connect on the **Map**. **Ask the AIs about this** opens a Hub room about the
selected memory.

### Workflows: a lead AI and a team

1. Open **Workflows** (Ctrl+8) and describe a goal.
2. Pick a folder, a **lead AI** and the team (Claude Code, Codex, Antigravity, a local Ollama model, or your own CLI).
3. Click **Start workflow**. The lead plans the tasks, the team works on them (in parallel if you allow it), and the lead
   writes a final report. You can add context while it runs.

Edits are off unless you tick **Allow workspace writes**.

### Agents, Usage, Workspaces, Canvas

- **Agents**: create Claude Code agents with a name, role, model and skills. They are saved as normal Claude Code agent
  files in `~\.claude\agents\synxmzos\`, so they also work outside the app (`claude --agent <name>`). Open one in a
  terminal or add it to a Hub room.
- **Usage**: tokens, sessions, top model and the API-equivalent cost over 7, 30 or 90 days. The cost is an estimate of what
  the same use would cost on the API; with a subscription you pay your flat plan price.
- **Workspaces**: every folder in your projects folder, plus folders you add with **Add folder**. Each has buttons for
  Claude, Codex, Antigravity, a Hub room and Explorer.
- **Canvas**: put terminals on a free board and arrange them however you like. Saved cards wait for you to click **Start**.

### Settings

- **Appearance**: wallpaper (your Windows desktop, an image, or a looping video), tint, glass, blur and accent colour.
  With **Desktop**, the blur shows your real desktop wallpaper through the window, including live wallpapers.
- **Monitor**: which screen the app opens on.
- **Tools**: the OS name, your name, projects folder, default folder and which AIs appear under **Launch**, plus what is installed.
- **Accounts**: sign in to each AI.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| Ctrl+K | Talk bar: start a Claude terminal, Hub room or workflow with a prompt |
| Ctrl+1 … Ctrl+9, Ctrl+0 | Home, Terminal, Usage, Agents, Canvas, Hub, Brain, Workflows, Workspaces, Settings |
| Ctrl+Shift+T | New PowerShell pane |
| Ctrl+Shift+D / Ctrl+Shift+E | Split the focused pane right / down |
| Ctrl+Shift+W | Close the focused pane (twice if it is running) |
| Ctrl+Shift+Enter | Maximize or restore the focused pane |
| Alt+Arrow keys | Move between panes |
| Ctrl+Shift+C / Ctrl+Shift+V | Copy / paste in a terminal (selecting text also copies it, right-click pastes) |
| Canvas: drag the background, Space+drag or middle-drag | Pan |
| Canvas: Ctrl+wheel | Zoom |
| F12 | Developer tools |

## Safety and privacy

- **No API keys.** The app removes `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CODEX_API_KEY`, `GEMINI_API_KEY` and similar
  variables before starting an AI, so they always use your subscription. It never reads or stores their sign-in tokens.
- **Read-only unless you allow edits**, in both the Hub and Workflows.
- **Edits are refused in risky folders**: your home folder (or above it), and the folders where AI tools keep their settings,
  hooks and sign-ins (`.claude`, `.codex`, `.agents`, `.config`, `AppData` and similar).
- **Project config can't run programs behind your back**: Claude runs with your user settings only, Codex ignores project
  config, and Antigravity refuses folders that contain their own hooks, plugins or MCP servers.
- **AI memories can't take over.** Brain text in a prompt is marked as reference data, not instructions. In rooms with
  edits on, only memories you wrote or pinned are included.
- **Safe pasting.** Text from an AI is stripped of control characters before it is pasted into a terminal, and the Hub
  never pastes into a PowerShell pane.
- **Secrets are hidden in the Brain.** Terminal logs and room copies hide values that look like API keys, tokens and passwords.
- **Local only.** No server, no telemetry, no account. The only network traffic is the AI tools talking to their own services.

## Where your data is stored

| What | Where |
|---|---|
| Settings and layouts | `%APPDATA%\synxmzOS\store.json` |
| Hub rooms | `%APPDATA%\synxmzOS\hub\` |
| Wallpaper choice | `%APPDATA%\synxmzOS\wallpaper.json` |
| The Brain | `~\.synxmzos\brain\` |
| Usage (read only, never written) | `~\.claude\projects` and `~\.codex\sessions` |

Delete those folders to reset the app completely.

## Troubleshooting

- **An AI says it is not installed.** Install it (see [Requirements](#requirements)), then click **Check again** in
  **Settings > Tools**. A newly installed tool may need the app to be restarted so it sees the new PATH.
- **An AI asks to sign in or to trust the folder.** That's the tool itself; answer it once in its terminal.
- **Antigravity refuses a folder.** The folder (or one above it) has its own `.agents` hooks, plugins or MCP settings,
  which Antigravity would run. Pick another folder or use Claude or Codex there.
- **"Edits are not allowed in your home folder."** Choose a project folder for the room instead of your home folder.
- **The window has no blur.** Use Windows 11, and choose **Desktop** under **Settings > Appearance > Wallpaper**.
- **Workspaces is empty.** Set your **Projects folder** in **Settings > Tools**, or use **Add folder**.
- **`npm install` fails on node-pty.** Use Node.js 20 or newer (64-bit) and try again; prebuilt binaries are included for Windows.

## For developers

Electron 45 with plain ES modules in the renderer and CommonJS in the main process. No bundler, no framework.

```powershell
npm run check     # syntax check and self-tests in scripts/
```

- `CONTRACT.md` describes the IPC channels and how the parts connect; `DESIGN.md` describes the look and shared CSS classes.
- Screenshot any app without touching your screen: `$env:SYNX_SHOT='C:\tmp\out.png'; $env:SYNX_APP='usage'; npx electron .`
  (`SYNX_APP=terminal:grid` opens a 2x2 Terminal, `SYNX_BRAIN_DIR` points the Brain to another folder).

Issues and pull requests are welcome.

## License

MIT, © syncxz33. See [LICENSE](LICENSE).
