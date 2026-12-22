# Case study: Outrobe

**A private wardrobe app, from idea to tested release.**
Role: product owner, designer and tester, by Jei Pratheesh. Prototyped with Claude (Anthropic).

## The problem

A full closet, and still the same few outfits. New purchases repeat what is already there. Existing
closet apps ask for an account, keep photos of your clothes and body on their servers, or charge a
subscription.

## The goal

See every piece at a glance, get outfits that make sense for the day, and stop buying the same thing
again. All of it private, free, and easy enough for someone else to install.

## What I did

I started from an idea I liked, a shared page that turned a closet into an outfit wheel, and asked what
it would take to use something like it every day. I set the requirements, tried each version, and
decided what stayed. Claude wrote the code quickly enough to test an idea the same day.

### Trying it changed it

| What I noticed | What changed |
|---|---|
| Random outfits put black on black at 35° | Suggestions now start from the weather and explain themselves |
| One body-shape choice doesn't describe most people | Several can be chosen, and contradictions switch off |
| Fixed skin-tone blocks didn't match | A slider to match against a hand |
| *Add photos* and *Open folder* did the same thing | One button |
| Automatic cutting failed on a cap photographed while worn | An outline tool: draw roughly, and it finds the piece inside |
| 3D outfits looked good but didn't help anyone get dressed | Removed |

### Making it ready for others

The prototype worked, but its code was dense, partly borrowed and only tested by hand. Before
publishing it I had all of it restructured into small, commented modules, the borrowed parts written
from scratch, the sample pictures replaced with openly licensed ones, and automated tests added.

Those tests found problems that daily use had not: the page could fail to start under load, strong pinks
were counted as green, and a click during loading was ignored.

## Results

| Measure | Result |
|---|---|
| Automatic cut-outs on 12 test photos with a known shape | 97% average match |
| Two garments in one photo | 49% match automatically, 98% with an outline |
| Rewrite compared with the prototype | Same results in over 19,000 rule comparisons, apart from the colour bug it fixed |
| Automated tests | 18 for the rules, 27 for the server, and 20 in each of three browser engines |
| Running cost | Nothing |

The photo figures come from composed test photos. A full set of real phone photos is still to be tested.

## What I learned

- **Real use finds what tests miss, and tests find what real use misses.** Both were needed.
- **Let people correct the computer.** An outline tool did more than a better model might have.
- **Remove what doesn't earn its place.** 3D took effort to build and was right to drop.
- **Check names, licences and borrowed work early.** Two names were taken, most sample pictures couldn't be published, and the licence I first had in mind didn't do what I wanted.

## Next

A database, TypeScript, and in time an online version. See the [roadmap](roadmap.md).
