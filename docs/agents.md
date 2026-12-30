# Working with AI agents

An AI agent such as Claude Code, Codex or Cursor can work on your game through Tenfold Studio. It reads the project, changes it,
simulates battles, walks the story, plays the game and saves, using the same data and checks as the editor. The connection uses
[MCP](https://modelcontextprotocol.io), which most agents support.

## Connecting

1. Open your project and go to **Settings → Editor → AI agents**.
2. Turn on **Let them connect to this project**.
3. Choose **Copy configuration** and paste it into your agent's MCP configuration. For Claude Code, that's a file called
   `.mcp.json` in the folder where you start it.

The configuration looks like this:

```json
{
  "mcpServers": {
    "tenfold-studio": { "command": "node", "args": ["/path/to/agent.cjs", "/path/to/your/project"] }
  }
}
```

It needs [Node.js](https://nodejs.org) 22 or later. Without it, open **Without Node.js** in the same settings and copy the direct
connection. That one includes a private key, so keep it out of the project and don't share it.

### With the editor open or closed

| | Editor open, connection on | Editor closed, or connection off |
| --- | --- | --- |
| Works on | What's on your screen, saved or not | The project folder |
| Changes | Appear right away, as steps you can undo | Stay in the agent's memory until it saves |
| Playing and screenshots | Yes | No |
| Direct connection (without Node.js) | Yes | No |

The same configuration works in both cases, and the agent switches by itself. If it has unsaved changes on the folder, it stays
there until it saves or undoes them.

## What it can do

| Tool | Purpose |
| --- | --- |
| `overview` | A summary of the game, its problems and what you have open. |
| `read`, `find` | Read any part of the project, search its text, or list where an id is used. |
| `schema`, `docs` | Look up the fields of anything it can write, and the engine and editor guides. |
| `edit` | Create, change, copy, rename, delete, place events and paint maps. |
| `check` | List the problems in the project. |
| `project` | Save, undo and redo. |
| `simulate`, `story` | Run hundreds of battles, or walk the whole story looking for what can't be reached. |
| `play` | Open the game at a tile, in a battle or at the title, press keys, read the screen as text and take screenshots. |
| `plugin` | Read, create and write plugins, and see their compile errors. |

Answers are short on purpose, because agents pay for every word they read. A map is a small grid of characters, an event is one line
per command, and an edit only answers with what changed. Details are read when they're needed.

## Staying in control

- The connection is off until you turn it on, separately for each project. That choice is kept with the app and not in the project,
  so a project you download can't turn it on.
- Each edit is one undo step, named *Agent: …*. An edit that would add an error, or a value that doesn't fit its field, is
  rejected whole.
- An agent can't overwrite something you changed after it read it, and it can't undo your steps.
- An agent can save. If the files changed outside the editor, it can't overwrite them. That decision is yours.
- The bar at the bottom shows the last thing an agent did, with a button to disconnect it.
- It plays in its own window, without sound and without your saved games.

### Plugins

Plugins are code, and they run inside your game, including the version you export. Writing them or turning them on needs a second
permission, **Let them write plugins**. A plugin is saved as soon as it's written, and that can't be undone, so keep your project in
git if you allow it.

With the editor closed, that permission is the `--plugins` option at the end of the configuration. *Copy configuration* adds it if
the permission is on. Remove it to take the permission away.

### Safety

The editor only listens on your own computer (`127.0.0.1`), and only answers requests that carry the key. Web pages are always
refused. The key is stored in a file only your user can read, and **Change the key** replaces it. The agent can only reach the
open project. It has no tool to run commands, use the network, export or open another project.

These limits apply to this connection. An agent that also has access to your files, as most coding agents do, can still change the
project folder on its own.

## Limits

- It can't import images or sounds. It uses what's already in `assets/`.
- Painting places the exact tiles it's told to. Automatic brushes are only in the editor.
- Songs from the composer are rendered by the editor. If an agent changes one with the editor closed, the audio is updated the next
  time you save or play in Tenfold Studio.
- Simulated battles and story walks don't run plugins.
