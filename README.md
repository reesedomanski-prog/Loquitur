# LOQUITUR

LOQUITUR is an AI study platform for law students. Its assistant, Res, works from your own course materials to build outlines, write practice questions, brief cases, help with Bluebook citations, and keep track of your schedule and deadlines.

**Created by Reese Domanski and Yami Palacios.** LOQUITUR began as a group project in Spring 2026 and was developed further by Reese Domanski and Yami Palacios as an independent project in Fall 2026.

## Use it in your browser

Open the LOQUITUR website (the link in the "About" section of this page), choose an AI provider, paste your API key, and click **Enter LOQUITUR**. Nothing needs to be installed.

You need your own API key from one of these providers:

| Provider | Where to get a key |
| --- | --- |
| Gemini (free tier available) | [aistudio.google.com](https://aistudio.google.com) |
| Claude | [console.anthropic.com](https://console.anthropic.com) |
| OpenAI | [platform.openai.com](https://platform.openai.com) |

Your key and your data are saved only in your own browser. They are never sent to us or stored on GitHub. The only outside requests LOQUITUR makes are your AI requests, which go straight from your browser to the provider you chose. Because everything lives in your browser, clearing your browsing data or switching browsers or computers starts you over.

## What it does

- **Courses and materials.** Upload syllabi, slides, notes, and readings for each class. Res reads a syllabus and fills in the class schedule and due dates.
- **Calendar.** A weekly class schedule built from your courses, plus deadlines, recurring assignments, canceled classes, and a record of completed work.
- **Outlines and study tools.** Outlines, quizzes, flashcards, and hypotheticals drawn only from what your class has covered. Res remembers the topics you miss and steers you back to them.
- **Notes.** Res can reorganize your notes and add diagrams where a topic benefits from one. You can also link a Google Doc of notes for Res to study from.
- **Case briefs and Bluebook citations,** with a saved citation history.
- **Bar preparation** for every U.S. jurisdiction, plus career and wellness pages, including a billable-hours timer.
- **Course AI policies.** Record each professor's AI policy from the syllabus. Res warns you when a request may conflict with it; the decision is yours.

## Optional: use LOQUITUR through Claude or Codex

LOQUITUR includes an agent server that lets Claude (the Claude desktop app or Claude Code) or OpenAI's Codex work inside LOQUITUR for you. You can ask, for example, "Add an assignment to Torts due Friday at noon" or "Quiz me on my weak areas," and the change appears in the app within a few seconds. This runs on your existing Claude or ChatGPT subscription, so no API key is needed for it.

The agent server runs on your own computer, so it works with a downloaded copy of LOQUITUR rather than the website:

1. On this page, click the green **Code** button, then **Download ZIP**.
2. Unzip it somewhere permanent, such as your Documents folder.
3. Open `index.html` from that folder and click **⚡ Use with Claude or Codex** in the sidebar. The setup commands there are filled in with your folder's location.

Full instructions are in [SETUP.md](SETUP.md).

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole app. This is the website. |
| `loquitur-server.js` and the other `.js` files | The optional agent server for Claude and Codex. |
| `package.json`, `package-lock.json` | The packages the agent server needs. |
| `SETUP.md` | Setup instructions for the agent server. |

## A note on AI use

LOQUITUR is a study aid. Check every rule, case, and citation it produces against your own materials, and follow your school's and each professor's rules on AI use.

## License

Released under the MIT License. See [LICENSE](LICENSE).
