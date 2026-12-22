# Changelog

Notable changes in each version. Versions follow [semantic versioning](https://semver.org).

## 1.0.0 - 2026-12-23

The first version prepared for others to use.

### Features
- Closet with headwear, tops, bottoms and shoes, filled by putting photos in folders
- Background removal on the computer itself, with outline, by-hand and by-colour cutting, and erase and bring-back brushes
- Outfit suggestions for the weather, the occasion and the wearer, with reasons
- Shopping ideas, a check before buying, and a colour balance per category
- Size, "made for", warmth, fit and occasions for every piece
- History of worn outfits, most worn pieces and pairings
- Sample clothes to try it with

### Changed while preparing this version
- All code split into small, commented modules. The stage and the cutting tools were written from scratch
- Every address of the server's data interface now needs the app's own header, reading included
- Works in Safari's engine, which saves cut-outs in another format
- Settings can be changed in a `.env` file

### Fixed while preparing this version
- Strong pinks were counted as green in the shopping advice
- The page could fail to start when many files were requested at once
- A view opened while the clothes were loading was replaced by the outfit view
- On Linux and macOS, reopening the app soon after closing it said another program had the port
