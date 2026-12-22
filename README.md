# Outrobe

**A wardrobe app that runs entirely on your own computer.** Put photos of your clothes in a
folder. Outrobe cuts them out, suggests outfits that suit the weather, the occasion and you, and
tells you what is (and isn't) worth buying next.

![The outfit view: a suggested outfit on a stage, with the day on the left and the pieces on the right](docs/images/outfit.webp)

- **Suggestions with reasons.** Based on temperature, sun, rain, the occasion and your own answers about shape, colouring and taste.
- **Cut-outs without effort.** Backgrounds are removed on your computer. When that isn't perfect, draw an outline, cut by hand, or touch up with a brush.
- **Honest shopping advice.** What would help on the most days, and a warning before you buy a fourth black tee.
- **Private.** No account and no cloud. Your photos never leave the computer. The only thing that goes online is the town you choose for the forecast.
- **Free.** No subscriptions or paid services.

## Start

You need [Python 3.12 or newer](https://www.python.org/downloads/) and a current browser.

1. Download this repository (**Code**, then **Download ZIP**) and unpack it.
2. Open **`Start Outrobe.bat`** on Windows, or run **`sh start.sh`** on macOS and Linux.

The first start takes a few minutes. It downloads the packages and a background-removal model
(about 180 MB) into this folder and nowhere else. To remove Outrobe, delete the folder.

It opens in your browser and stops by itself about 20 seconds after you close the tab.

> Tested on Windows. The automated tests also run on Linux. macOS should work but hasn't been tried.

## Add your clothes

Press **Open folder** in **Closet** and put photos in the folder that matches. They are cut out and
appear by themselves.

| Folder | For |
|---|---|
| `photos/headwear` | caps, hats, beanies |
| `photos/tops` | shirts, knits, jackets |
| `photos/bottoms` | trousers, jeans, shorts |
| `photos/shoes` | shoes, one pair per photo |

One item per photo works best, all of it in the picture, in even light. JPG, PNG, WebP and HEIC
(iPhone) all work. Warmth and occasions are guessed from the file name, so `Wool jumper.jpg` is a
good name. The pencil in Closet corrects anything.

Everything you add is in `photos` and `data`. Copy those two folders to make a backup.

## Settings

Everything works without settings. To change the port or where your clothes are kept, copy
`.env.example` to `.env` and edit it.

## For developers

No build step: the browser runs the files in `web` as they are. Node.js is only used for the tools
and tests. Versions are in `.python-version`, `.nvmrc`, `requirements.txt` and `package.json`.

```sh
python -m outrobe                             # start the app
python -m unittest discover tests/server      # server tests, no packages needed

npm ci                                        # tools and test packages
npm test                                      # rules and geometry
npx playwright test --project=edge            # browser tests in installed Edge
npx playwright install && npm run test:browsers   # Chromium, Firefox and WebKit
npm run lint                                  # style and likely mistakes (npm run format fixes)
ruff check . && ruff format --check .         # the same for Python
```

Start reading at `web/js/main.js` for the page and `outrobe/__init__.py` for the server.

| Document | About |
|---|---|
| [Requirements](docs/requirements.md) | What it does, and what it leaves out |
| [User stories](docs/user-stories.md) | Who wants what, and when it counts as done |
| [Architecture](docs/architecture.md) | The parts and how they work together |
| [Design decisions](docs/design-decisions.md) | What was chosen, instead of what, and why |
| [How it decides](docs/how-it-decides.md) | The rules behind suggestions and shopping advice |
| [Privacy and security](docs/privacy-and-security.md) | What is stored, what goes online, and what protects it |
| [Test plan](docs/test-plan.md) | Test cases and results |
| [Roadmap](docs/roadmap.md) | What is next, and what may come later |
| [Case study](docs/case-study.md) | The story of the project |
| [Changelog](CHANGELOG.md) | What changed in each version |

## Licence

Source available under the [PolyForm Noncommercial License 1.0.0](LICENSE), copyright Jei Pratheesh.

- **You may** use, change and share it for noncommercial purposes. Keep the licence and the copyright notice with it.
- **To make money with it**, you need a paid licence first. Open an issue to ask.

The bundled libraries and sample pictures keep their own licences. See [CREDITS.md](CREDITS.md).
The idea was inspired by [Hunting tooth closet](https://claude.ai/artifact/4sPPy8iXEm3MU6jSPsNFjY)
by @sachagucci, and the app was prototyped with [Claude](https://claude.com) by Anthropic.
