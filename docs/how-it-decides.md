# How it decides

The rules are written by hand. They are common styling advice, not science, and never a judgement of
anyone's body. The code is in `web/js/suggest.js` and `web/js/shop.js`.

## Outfits

Every piece gets points for the day. Every top is then tried with every bottom.

1. **Warmth.** At 12° a piece should be warm, at 26° light. Being too warm costs more than being too light, and more again in the heat. People who feel hot or cold easily are treated as if it were 3° warmer or colder.
2. **Sun.** From 24° dark cloth loses points, up to the full amount at 32°. It counts most on top.
3. **Rain.** From a 50% chance, shoes that can't get wet and pale trousers lose points.
4. **Occasion.** A piece that isn't marked for the occasion loses many points.
5. **Together.** Some contrast helps. Two patterns or two strong colours clash. All dark in the heat loses a lot.
6. **The owner.** Shape, height, build, colouring and favourite fit add or take away a little, never more than two points. The weather always wins.
7. **Variety.** Pieces worn in the last three days lose a little. One of the good outfits is then drawn at random, better ones more often.

A hat is only suggested when it suits the occasion, or protects someone with little hair from sun or cold.

## Shopping

1. The closet is scored on 15 to 20 sample days that fit the owner's climate: different temperatures and occasions, a third of them wet.
2. Each of 22 kinds of item is tried in several colours. Its *gain* is how much better those days get.
3. Every piece in that colour family already in the closet takes a little off.
4. The best idea is treated as bought, and the search repeats. So the list never suggests the same thing twice. It stops at six ideas, with at most two per category.

| Verdict | When |
|---|---|
| **Skip it** | There are three or more in that colour family, making up at least 30% of the category, or it adds next to nothing |
| **Nice, but not needed** | It helps a little |
| **Good buy** | It clearly improves the outfits |

It judges the kind of item and its colour. It knows nothing about quality, cut or price.

## Where the first guesses come from

Warmth, fit and occasions are guessed from words in the name: "linen" is light, "wool" is warm, "chino"
suits work. A piece whose name says nothing asks to be filled in. The owner's own choice always counts.
