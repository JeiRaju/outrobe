# Architecture

One small Python program serves one web page to the same computer. There is no build step, database
or framework.

```mermaid
flowchart LR
  P[Photo folders] --> S[Python server]
  S --> R[Background removal]
  B[Page in the browser] <--> S
  S <--> D[(data folder)]
  S -. town only .-> W[Open-Meteo]
```

## Folders

| Folder | Holds |
|---|---|
| `outrobe/` | The server, in Python |
| `web/` | The page: `index.html`, `style.css`, `js/` and the libraries in `vendor/` |
| `demo/` | Sample clothes |
| `tests/` | `unit` (rules and geometry), `server`, and `browser` |
| `photos/`, `data/` | The owner's clothes. Created on the first start, never in the repository |
| `.venv/`, `models/` | Packages and the model. Created by `install.py`, never in the repository |

## Server

| Module | Job |
|---|---|
| `app.py` | Starts the server and opens the browser |
| `handler.py` | Which addresses exist, who may use them, and what is sent back |
| `storage.py` | The saved state, cut-outs and photo folders |
| `remover.py` | Background removal with the IS-Net model |
| `weather.py` | The only outgoing connection |
| `tabs.py` | Counts open tabs and stops the server after the last one |
| `config.py` | Folders and settings |

Only `remover.py` needs packages. Everything else uses Python's standard library.

### Addresses

All of these start with `/api/` and need the header `X-Outrobe: 1`, except `alive`.

| Request | Does |
|---|---|
| `GET ping` | Says it is Outrobe, which version, and whether background removal is installed |
| `GET state`, `PUT state` | Reads or saves everything the page remembers |
| `GET demo` | Lists the sample clothes |
| `GET photos`, `POST photos?kind=&name=` | Lists the photos in the folders, or adds one |
| `GET photo/{id}` | One original photo |
| `POST cutout?area=` | Removes a background, optionally inside an outline |
| `PUT cut/{id}` | Saves a cut-out |
| `DELETE piece/{id}` | Moves a piece's photo to `photos/removed` |
| `POST open?kind=` | Opens a photo folder on the computer |
| `GET places?q=`, `GET weather?lat=&lon=` | Town search and forecast, through Open-Meteo |
| `GET alive` | Stays open as long as the tab does |

## Page

```mermaid
flowchart TD
  main --> views[outfit + day-panel, closet + editor, shopping, history, profile]
  views --> stage & pieces
  views --> rules[suggest, shop, colour]
  importer --> cutting --> colourcut[colour-cut]
  editor --> cuteditor[cut-editor] --> cutting
  stage & pieces --> state --> api --> server[(Python server)]
```

- **State:** `state.js` holds everything that is remembered, checks it when it loads, and saves it. After a change, a view calls `save()` and sends a `refresh` message.
- **Messages:** `events.js` has three: `refresh`, `rebuild` and `go`. Views react to them instead of importing each other.
- **Rules:** `suggest.js`, `shop.js` and `colour.js` know nothing about the page, so they can be tested without a browser.
- **Stage:** `stage.js` positions pictures with CSS transforms. It only runs while something moves.

## Adding a piece

1. The page asks for the list of photos every four seconds while it is visible.
2. A photo's id comes from its content, so a copy is recognised. Photos that are still being copied are left out of the list.
3. The page gets the photo and asks the server to remove the background. If nothing stands out, it cuts by colour.
4. `image.js` trims the edges and measures the main colour and where the body or waistband is.
5. The cut-out and the piece's details are saved.

## Saved data

`data/closet.json` holds a revision number and the state. A save is only accepted when it names the
latest revision. Otherwise the server answers 409 and the page loads the newer state. The previous
version is kept as `closet.backup.json`. The property names are explained in `state.js` and at the top
of `suggest.js`.
