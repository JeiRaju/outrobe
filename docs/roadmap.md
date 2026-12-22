# Roadmap

Plans, not promises. The order may change.

## Next

1. **Test with a full set of real photos**, then keep, improve or replace the background removal.
2. **A database instead of the JSON file.** SQLite fits best: it comes with Python, stays one local file, and only saves what changed. Existing closets are converted automatically, with a backup.
3. **TypeScript.** The rules and the saved data benefit first, because mistakes there are easy to miss. It can be done one file at a time.

## Later

4. **React.** It makes sense once there are more screens or an online version: the views would be shorter and share parts with a mobile app. It needs a build step, so it should come together with that work and not before. The rules, server and tests can stay.
5. **A better cropping model of our own.** Trained or tuned on clothes, with the outlines and corrections people make as examples, but only if they choose to share them. The goal is to beat IS-Net on worn pieces, straps and clothes that match their background.
6. **Skin tone from a photo of the arm**, instead of choosing it by eye. It needs something white in the picture to correct for the light. The photo would be used once and not saved, and the slider would stay.
7. **3D outfits on a mannequin** that matches the shape, height and skin tone in Settings, with clothes that move. The first 3D attempt was removed because it had little value. A good one needs photos of front and back, or generated garment models.
8. **A dark theme**, if it works with the coloured stage and still shows dark clothes clearly. Otherwise it will be dropped.

## An online version

Everything is local today. Hosting it would let people use it without installing anything, but changes a
lot:

| Needed | Why |
|---|---|
| Accounts and sign-in | Everyone may only see their own closet |
| A hosted database and photo storage | They replace the local files |
| Background removal on a server or in the browser | The model is 171 MB and needs processing power |
| Privacy policy, consent, export and deletion | Photos and body details are sensitive |
| Limits and monitoring | They prevent misuse and surprise bills |
| A weather plan that allows it | Open-Meteo's free service is for noncommercial use |

A sensible first step is a demo with sample clothes and no uploads. The local version stays, for people
who want full privacy.

After that:

- **A mobile app that syncs**, to photograph clothes and check outfits on the go.

## Far away

- **An AI model** for suggestions, shopping and wherever else it helps. It could learn from what is worn and what is skipped. The written rules stay as a starting point and a safety net, and reasons must still be shown.
