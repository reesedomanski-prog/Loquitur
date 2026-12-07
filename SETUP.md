# Using LOQUITUR with Claude or Codex

The LOQUITUR website works on its own with your API key. This guide is for the optional agent server, which lets Claude or Codex work inside LOQUITUR for you. The server runs on your own computer, so it needs a downloaded copy of LOQUITUR.

The quickest route is the **⚡ Use with Claude or Codex** button in the app's sidebar. Opened from a downloaded copy, it shows every command below with your folder's location already filled in and a Copy button beside each one.

## 1. Download LOQUITUR

On the LOQUITUR GitHub page, click the green **Code** button, then **Download ZIP**. Unzip it somewhere permanent, such as your Documents folder. If you move the folder later, repeat steps 3 and 4.

From now on, open `index.html` from this folder rather than the website. The agent server can only sync with a copy opened from your computer. Courses and notes you entered on the website stay in that browser and don't carry over.

## 2. Install Node.js and the server's packages

1. Install Node.js 18 or later from [nodejs.org](https://nodejs.org) (the LTS version).
2. Open Terminal (Mac) or PowerShell (Windows), go to the folder, and install the packages:

   ```bash
   cd "path/to/your/LOQUITUR folder"
   npm install
   ```

   Tip: type `cd ` and drag the folder into the Terminal window to fill in its path.

3. Note the full path of the server file: the folder path followed by `/loquitur-server.js`. On a Mac, running `pwd` in the folder prints the folder path.

## 3. Connect your agent

**Claude desktop app.** Open Settings, then Developer, then Edit Config, and add this to `claude_desktop_config.json`. If the file already has an `mcpServers` section, add the `loquitur` entry inside it.

```json
{
  "mcpServers": {
    "loquitur": {
      "command": "node",
      "args": ["/full/path/to/loquitur-server.js"]
    }
  }
}
```

If Claude can't find `node`, replace `"node"` with its full path, which `which node` prints in Terminal.

**Claude Code.**

```bash
claude mcp add loquitur --scope user -- node "/full/path/to/loquitur-server.js"
```

**Codex** (the terminal version, the editor extension, and the desktop app all share this setting). Run this in Terminal, not inside Codex:

```bash
codex mcp add loquitur -- "$(which node)" "/full/path/to/loquitur-server.js"
```

## 4. Restart and check

Quit Claude or Codex completely (Cmd+Q on a Mac) and reopen it. Ask it, "What's my Loquitur status?" While the agent is open, the setup window in the app reads Connected.

## How syncing works

While Claude or Codex is open, the server shares your data with the app at `http://127.0.0.1:47811`, which only your own computer can reach. Changes made in either place appear in the other within about five seconds. Your data is saved in `~/.loquitur/state.json` on the agent's side and in your browser on the app's side. Nothing is sent anywhere else, apart from AI requests to the provider you chose.

When the agent is closed, the app keeps working on its own and catches up the next time it connects.

## Things to ask

- "Add Civil Procedure, Mon/Wed 9:00 to 10:15 in Room 214, then show my weekly schedule."
- "Import this syllabus: ~/Downloads/syllabus.pdf"
- "Add these lecture slides to Torts." (attach the files)
- "Give me an MBE quiz on Torts focused on my weak areas." Answer it, then: "Grade it."
- "Fix this cite: International Shoe v. Washington 326 US 310 (1945)."
- "What's coming up in the next two weeks?" / "Mark the memo done." / "Move the moot court brief to Friday."
- "Reflection papers are due every Friday at noon from Sept 4 to Nov 20."
- "Torts is canceled on Nov 18."
- "Link my Contracts notes Google Doc: https://docs.google.com/..." (the doc must be shared as "Anyone with the link")
- "Brief Brandenburg v. Ohio for Con Law, short version."
- "Log 47 minutes on the clinic matter for research, then export my hours."

## Optional: let the server call the AI itself

By default the server hands its AI work to Claude or Codex, so it needs no key. To have it call a provider directly instead, add this to the `loquitur` entry in the config above:

```json
"env": { "LOQUITUR_PROVIDER": "gemini", "LOQUITUR_API_KEY": "your-key" }
```

`LOQUITUR_PROVIDER` can be `gemini`, `claude`, or `openai`.

## After updating LOQUITUR

When you download a newer version, replace the files in your folder, run `npm install` again, then quit and reopen Claude or Codex so it starts the new server. Reload `index.html` in your browser.
