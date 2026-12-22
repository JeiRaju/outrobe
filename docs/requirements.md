# Requirements

What Outrobe does. The last column shows which [test cases](test-plan.md) cover it.

## Features

| ID | The app... | Tests |
|---|---|---|
| F-01 | keeps clothes in four categories: headwear, tops, bottoms and shoes, each with its own photo folder | TC-01 |
| F-02 | finds new photos by itself, waits until they have fully arrived, and adds each photo only once | TC-01 to TC-05 |
| F-03 | reads JPG, PNG, WebP and HEIC photos and explains when it can't read one | TC-03, TC-04 |
| F-04 | removes backgrounds on the computer itself, or cuts by colour when that isn't installed | TC-06, TC-23 |
| F-05 | finds a piece inside an outline drawn by the user | TC-07, TC-08 |
| F-06 | cuts exactly along a line drawn by the user, and offers erase and bring-back brushes with undo | TC-09, TC-10, TC-24 |
| F-07 | stores a name, size, who it is made for, warmth, fit and occasions for every piece, and searches name and size | TC-25 |
| F-08 | suggests an outfit for the temperature, sun, rain and occasion, and says why | TC-11, TC-26 |
| F-09 | lets the user lock, skip and change each category, by button, dragging or keyboard | TC-27 |
| F-10 | shows other outfits that suit the same day | TC-26 |
| F-11 | takes optional answers about shape, height, build, colouring, hair, warmth and taste into account | TC-12, TC-28 |
| F-12 | deletes those answers on request, from the backup as well | TC-13 |
| F-13 | gets a forecast for a chosen town, or uses a temperature set by hand | TC-29, TC-30 |
| F-14 | keeps track of laundry and leaves those pieces out | TC-31 |
| F-15 | logs what was worn and shows it in a calendar, with most worn pieces and pairings | TC-32 |
| F-16 | suggests what to buy, and gives a verdict on something the user has spotted | TC-14, TC-15 |
| F-17 | shows the colours in each category and points out when there are too many of one | TC-14 |
| F-18 | comes with sample clothes that can be edited, restored and hidden | TC-24 |

## Qualities

| ID | Quality | Target | Tests |
|---|---|---|---|
| Q-01 | Privacy | Only the chosen town goes online | TC-16, TC-29 |
| Q-02 | Security | Other websites and computers can't use the server | TC-17 |
| Q-03 | Safe saving | A crash or a second tab never loses saved data | TC-33 |
| Q-04 | Works everywhere | Current Edge, Chrome, Firefox and Safari, from phone width upwards | TC-20, TC-21 |
| Q-05 | Works offline | Everything except the forecast and town search | TC-30 |
| Q-06 | Easy to install | One file to open, nothing outside its folder | TC-19 |
| Q-07 | Leaves nothing running | Stops about 20 seconds after the last tab closes | TC-18 |
| Q-08 | Free | No paid services, accounts or trials | |
| Q-09 | Accessible | Keyboard control, labels for screen readers, and respect for reduced motion | TC-27 |

## Left out on purpose

- **3D outfits.** Built, then removed: without photos of the back of each piece they added work but little value. A better version is on the [roadmap](roadmap.md).
- **Accounts and cloud storage.** Not needed for a local app.
- **Shop prices and tracking.** The advice is about what the closet needs, not about selling.
- **Several people in one closet.** Use a separate folder for each person, with `OUTROBE_HOME`.
