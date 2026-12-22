# Privacy and security

## What is stored, and where

| What | Where |
|---|---|
| Photos | `photos/`. Removed pieces move to `photos/removed` |
| Cut-outs | `data/cutouts/` |
| Clothes, history, town and answers | `data/closet.json`, and one older copy in `closet.backup.json` |

All of it stays in the app's folder, or wherever `OUTROBE_HOME` points. Height and weight are used once
and never saved. **Forget my details** deletes the answers from both files.

The files are not encrypted. Anyone who can use the computer's account can open them.

## What goes online

| When | What | To |
|---|---|---|
| Searching for a town | The name typed in | Open-Meteo |
| Loading a forecast | The town's position, rounded to about a kilometre | Open-Meteo |
| Pressing *Look online* | A search for that item, such as "white linen shirt" | Google, in a new tab |
| First-time setup | Downloads only | The Python package index and GitHub |

As with any website, those services also see the computer's internet address. There is no tracking, and
the background-removal library's own usage reports are switched off.

## What protects it

| Risk | Protection |
|---|---|
| Someone on the same network | The server only listens on 127.0.0.1, which other computers can't reach |
| Another website reading or changing data | Every data address needs a header that browsers don't let other websites send |
| A website pretending to be this computer (DNS rebinding) | Requests for any other host name are refused |
| Names or files that contain code | Text is only ever added as text, and a lint rule blocks the unsafe alternatives |
| Scripts from elsewhere | A content security policy only allows the app's own files and connections |
| Reading other files through the server | Only listed files are served, and ids are checked before they become file names |
| A changed model download | It is only used if its SHA-256 checksum matches |
| Losing data in a crash | Files are written completely before they replace the old ones |
| Two tabs overwriting each other | A save based on an old version is refused |

## Not protected against

Other programs running on the same computer can talk to the server while it is open, just as they can
read the files. That is normal for a local app, but it is why this version must **not** be put on the
internet as it is. See the [roadmap](roadmap.md) for what an online version needs.

## Found a problem?

While the repository is private, tell the owner directly. Please don't include photos or personal
details in an issue.
