# Design decisions

| Decision | Instead of | Why | What it costs |
|---|---|---|---|
| Run on the owner's computer | A website with accounts | Photos and body details are private, and it costs nothing | No use from a phone, and one closet per folder |
| Plain JavaScript | React or another framework | Nothing to build, and easy to install | More hand-written page code. It gets harder as the app grows, so the [roadmap](roadmap.md) revisits this |
| Python's own web server | Flask or FastAPI | No packages to install or update | Some routing is written by hand |
| Packages inside the project folder | Global installs | Leaves the rest of the computer alone, and is easy to remove | Takes about 500 MB |
| IS-Net background removal | An online service | Free and private | A 171 MB download, and about a second per photo |
| Written rules for suggestions | An AI model | They work offline, explain themselves and can be tested | They don't learn from the owner's choices |
| Outline and by-hand cutting | Only a better model | No model gets every photo right, so the owner has the last word | A bigger editor |
| One *Open folder* button | A second *Add photos* button | Both did the same thing, which confused people | |
| Skin tone on a slider | Fixed blocks of colour | People fall between blocks, and holding a hand to the screen is easy | Screens show colours differently |
| Several body shapes at once | One choice | People are a mix. Choices that contradict each other switch off | |
| Never save height and weight | Storing the numbers | They are only needed once, to work out two answers | They have to be typed again to recalculate |
| One JSON file with a backup | A database | Easy to read, copy and repair | The whole file is rewritten on each save. SQLite is next |
| Stop 20 seconds after the last tab | Running in the background | No leftover program or open port | Reopening takes a moment |
| Safe, listed files only | Serving the whole folder | Photos, data and code can't be read by accident | New kinds of files need a line in `handler.py` |
| PolyForm Noncommercial licence | MIT | Others can learn from it and build on it, while commercial use has to be paid for | It is source available, not open source |

## Look and feel

- The stage colour follows the weather, so the page feels like the day it is planning for.
- Clothes sit close together, at one scale, so proportions can be compared.
- One serif for headings and one sans-serif for everything else.
- Movement shows where things come from. It is switched off for people who prefer reduced motion.
