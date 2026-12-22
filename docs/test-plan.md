# Test plan

## Approach

| Level | Covers | Tool | Runs |
|---|---|---|---|
| Rules | Suggestions, shopping, colours, outline geometry | Node's test runner | Every push |
| Server | Who may ask, files, saving, photos, weather | Python's `unittest` | Every push, on Windows and Linux |
| Browser | Everything a person does, start to finish | Playwright | Every push, in Chromium, Firefox and WebKit |
| By hand | Cut-out quality, first-time setup, look and feel | People | Before a release |

- Tests use an empty closet in a temporary folder and never touch real clothes.
- Tests never use the internet. Forecasts are made up.
- Browser tests fail on any error in the page, even when the test itself would pass.
- GitHub runs them for free on public repositories. Private ones have a monthly allowance.

How to run them is in the [README](../README.md#for-developers).

## Test cases

**A** = automated, **H** = by hand or with a one-off script.

| ID | Test | Expected | How | Result |
|---|---|---|---|---|
| TC-01 | Add photos to a folder, two in quick succession | All appear by themselves, cut out | A, H | Pass |
| TC-02 | Add the same photo twice, under another name | Added once | A | Pass |
| TC-03 | Add a file that isn't a photo | Refused, with a message | A | Pass |
| TC-04 | Add a HEIC photo | Converted and added | H | Pass |
| TC-05 | A photo that is still being copied | Waits until it is complete | A | Pass |
| TC-06 | 12 composed photos with a known outline | The cut matches the shape | H | Pass, 97% average match |
| TC-07 | Two garments in one photo, one outlined | Only the outlined one is kept | H | Pass, 98% match (49% without an outline) |
| TC-08 | Outline a cap in a photo of it being worn | Only the cap is left | H | Pass |
| TC-09 | Erase and undo | The piece is as before | A | Pass |
| TC-10 | Erase everything, then save | Refused, with a message | A | Pass |
| TC-11 | 200 suggestions at 34° | Never a warm piece or a beanie | A | Pass |
| TC-12 | Choose several body shapes | All count, contradictions switch off | A, H | Pass |
| TC-13 | *Forget my details* | Gone from the data file and its backup | H | Pass |
| TC-14 | Three black tops: check another | *Skip it*, and black is pointed out | A | Pass |
| TC-15 | Three black tops: check a white one | Not *Skip it* | A | Pass |
| TC-16 | Watch what the page contacts | Only this computer | A (policy), H | Pass |
| TC-17 | Other websites, host names, files and ids | Refused | A | Pass |
| TC-18 | Close the last tab | The server stops in about 20 seconds | H | Pass |
| TC-19 | First-time setup in an empty folder | Works without help | H | Pass in a new folder on the same computer. Another computer is still to be tried |
| TC-20 | All browser tests in each browser | Everything works | A | Pass in Edge, Firefox and WebKit |
| TC-21 | Phone, tablet and small laptop | Nothing sticks out sideways | A | Pass |
| TC-22 | A full set of real phone photos | Good cut-outs | H | Not run yet |
| TC-23 | Add a photo without background removal installed | Cut out by colour | A | Pass |
| TC-24 | Draw an outline, cut by hand, then restore a demo piece | Cut along the line, then back to the original | A | Pass |
| TC-25 | Edit name, size and "made for", then search | Saved, and found by size | A | Pass |
| TC-26 | Suggest an outfit | A full outfit, with reasons and alternatives | A | Pass |
| TC-27 | Change pieces by button, keyboard and dragging, with one locked | They change, the locked one stays | A | Pass |
| TC-28 | Work out height and build | Two answers saved, never the numbers | A | Pass |
| TC-29 | Choose a town | Shows its forecast, sends only a rounded position | A | Pass |
| TC-30 | No internet | A message, and suggestions still work | A | Pass |
| TC-31 | Put all tops but one in the wash | Only the clean one is suggested | A | Pass |
| TC-32 | Wear an outfit, then take it back | In the calendar, then gone | A | Pass |
| TC-33 | Save from two tabs | The older tab can't overwrite the newer save | A | Pass |
| TC-34 | Sunny day, little hair | A hat is suggested, except for work | A | Pass |
| TC-35 | 240 requests at once | All answered | A | Pass |
| TC-36 | Open a view while the clothes load | It stays open | A | Pass |

## Not tested

- Real Safari on a Mac or iPhone. WebKit is its engine, but not the whole browser.
- Setup on macOS.
- Screen readers. Labels are in place but nobody has tried them.
