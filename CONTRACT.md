# Your Personal OS build contract

Electron 45, no bundler, no framework. Plain ES modules in the renderer, CommonJS in main.
Run: `npm start` from this folder. Windows 11 only (acrylic blur shows the Wallpaper Engine desktop through the window).

## Hard rules
- **No API keys, ever.** AI tools run as their installed CLIs in a real PTY for interactive terminals or as non-interactive processes for workflows. Use the provider's existing subscription sign-in or local model. Never read, copy or forward their auth tokens.
- Only touch the files you own (listed in your brief). Need something from another area? Use the APIs below; if missing, say so in your report.
- No new npm dependencies unless your brief allows it. Installed: `@lydell/node-pty`, `@xterm/xterm`, `@xterm/addon-fit`.
- Renderer has no Node. Everything system-side goes through `window.os.invoke(channel, ...args)` / `window.os.on(channel, cb)` (returns an unsubscribe fn). Also `window.os.home` (home dir string).
- Never `exec` a string built from user input with a shell; use `execFile`/`spawn` with an args array.

## Main process
Each `main/*.js` exports `register({ ipcMain, app, send, getWindow })`. `send(channel, ...args)` pushes to the renderer.
Channel names are `<area>:<verb>`, e.g. `pty:spawn`, `usage:summary`.
Existing: `store:get(key, fallback)`, `store:set(key, value)`, `win:min|max|close|devtools`, `win:displays` -> [{id,index,primary,current,width,height,label}], `win:moveTo(displayId)`, event `win:state`.
The window opens on the monitor saved as setting `display` (a display id), else the 2nd monitor, else the primary.

Workflows are managed by `main/workflows.js`, with a saved provider registry and run history in the app's user-data directory. `workflow:start` accepts a goal, workspace, lead provider, selected team, concurrency and workspace-write preference. `workflow:changed` publishes the actual run snapshot. `workflow:message` adds context to a running workflow or requests a follow-up. The CLI adapter in `main/workflow-runner.js` sends prompts over stdin, uses provider-specific permissions, and exposes coarse activity plus actual user-visible responses. Custom local executables receive fixed argument lists and prompts on stdin, and enforce their own permissions.

## Renderer apps
`renderer/apps/<id>.js` default-exports:
```js
export default {
  id: 'usage', title: 'Usage', icon: '<svg ...>', // 18px stroke icon, currentColor
  group: 'build' | 'operate' | 'system',
  hotkey: '3',            // optional: Ctrl+<hotkey> opens it
  mount(el, ctx, params) { /* render into el; return optional cleanup fn */ },
};
```
`ctx` (from `renderer/shell.js`):
- `ctx.openApp(id, params)`: switch the main view to an app.
- `ctx.openTerminal({ tool: 'claude'|'codex'|'agy'|'shell', cwd, args, title })`: opens a new terminal tab in the Terminal app.
- `ctx.settings.get(key, fallback)` / `ctx.settings.set(key, value)`: async, backed by `store:*`. A set fires `ctx.on('settings', cb)`.
- `ctx.toast(text, kind)`: kind 'info'|'ok'|'error'.
- `ctx.workspaces()`: async list `[{ name, path }]`.
- `ctx.on(event, cb)` / `ctx.emit(event, data)`: renderer event bus.

Terminals are created with `renderer/lib/term.js` (`createTerminal(el, { tool, cwd, args }) -> { id, dispose(), focus(), fit() }`), so Terminal, Canvas and Agents all use the same code.

## Look
Glass over a blurred live wallpaper. Use the CSS variables in `renderer/css/os.css` (`--glass`, `--glass-strong`, `--stroke`, `--text`, `--muted`, `--accent`, `--radius`). Panels are translucent with `backdrop-filter: blur()`; never paint an opaque full-window background, or the wallpaper disappears.
Font: system `Segoe UI Variable`, mono `Cascadia Code`.

## Checking your work
`SYNX_SHOT=C:/path/out.png SYNX_APP=<id> npx electron .` opens the app on that screen, saves a screenshot after 4 s (`SYNX_WAIT` ms to change it), prints renderer warnings and errors, and quits. Read the PNG to look at it. The capture shows transparency where the acrylic wallpaper would be, which is expected.
For a main-process module, also unit-check its pure logic with plain `node` (an `assert` script under `scripts/`).

## v2: AI-only OS (Hub, Brain, tiled Terminal)
Apps now: Home, Hub, Terminal, Canvas, Workflows, Brain, Agents, Usage, Workspaces, Settings. Apps/Files/Notes were removed.
Groups: `build` = Home, Hub, Terminal, Canvas, Workflows. `operate` = Brain, Agents, Usage, Workspaces. `system` = Settings.
Hotkeys: home 1, terminal 2, usage 3, agents 4, canvas 5, hub 6, brain 7, workflows 8, workspaces 9, settings 0.
AI tools everywhere: `claude` (Claude subscription), `codex` (ChatGPT sign-in), `agy` (Antigravity, Google sign-in). Gemini CLI no longer signs in for individuals: do not offer it. PowerShell stays as `shell` in Terminal only.
Brand colours: Claude `#d97757`, Codex `#e8e8e8` (with `#10a37f` accent), Antigravity `#4f8cff`.
Markdown renderer: `renderer/lib/md.js` exports `md(src)` (escapes HTML first).

### Brain (main/brain.js, done)
Folder `~/.synxmzos/brain/` (`memory/*.md`, `rooms/*.md`, `terminals/*.log`, README.md). Entries are refs `kind:id` (kind = memory|room|terminal).
IPC: `brain:dir`, `brain:list({kinds})`, `brain:get(ref)`, `brain:save({id?,title,body,tags,source,pinned})`, `brain:remove(ref)` (memories only, moved to .trash), `brain:search(q,{limit,kinds})` -> entries with `score, snippet`, `brain:context(q)` -> prompt text. Event `brain:changed`.
Main modules: `require('./brain')` gives `save, search, context, writeRaw(kind,id,text), fileFor, ROOT, notify()`.

### Hub (main/hub.js + renderer/apps/hub.js)
Rooms where AIs talk to each other and to you. Each AI turn runs headless through `main/workflow-runner.js` (`runAgent`), sees the whole room transcript plus brain context, and can hand off by writing `@Name`.
Room: `{ id, title, cwd, mode: 'all'|'lead'|'mention', allowWrites, participants: [{ id, tool: 'claude'|'codex'|'agy', name, role?, agent? }], messages: [{ id, from: 'user'|participantId|'terminal', name, text, ts, status: 'done'|'running'|'error'|'stopped', activity? }], updated }`.
IPC: `hub:rooms` -> summaries, `hub:room(id)`, `hub:create(room)`, `hub:update(id, patch)`, `hub:delete(id)`, `hub:send(id, { text })` (user message, starts AI turns), `hub:post(id, { text, from, run })` (message from a terminal or another app; `run: true` starts AI turns), `hub:stop(id)`. Events `hub:changed(roomId, room)`, `hub:delta(roomId, messageId, textSoFar)`.
Renderer params: `ctx.openApp('hub', { roomId?, prefill?, addAgent?, cwd? })`.

### Terminal (tiled)
Terminal shows many panes at once in a resizable split layout. Each pane is a real PTY running `claude`, `codex`, `agy` or `shell`. `pty:spawn` accepts tool `agy`. Each session's plain-text output is mirrored to `brain/terminals/<id>.log` (last ~200 KB), so any AI can read the others.
Pane actions: send selected text to another pane (`pty:write`) or to a Hub room (`hub:post`).
`ctx.emit('sessions', [...])` keeps publishing the live session list for Home and Hub.

### Look v2
Keep the live wallpaper, its blur and the glass theme exactly as they are: do not change `renderer/lib/wallpaper.js`, `main/wallpaper.js`, the appearance defaults or the blur/opacity settings. Follow `DESIGN.md` (written by the design-system pass) and use its shared classes from `renderer/css/os.css` instead of inventing new base styles.
