/**
 * The categories, in the order they are worn from head to foot.
 *
 * To add one: add it here, give it a folder in server.py (FOLDERS), a size and place in
 * stage.js, and a weight in suggest.js (SUN_WEIGHT).
 */
export const KINDS = {
  hat: {
    name: "Headwear",
    one: "Headwear",
    folder: "headwear",
    icon: "baseball-cap",
    hint: "Caps, hats, beanies",
    optional: true,
  },
  top: { name: "Tops", one: "Top", folder: "tops", icon: "t-shirt", hint: "Shirts, knits, jackets" },
  bot: { name: "Bottoms", one: "Bottom", folder: "bottoms", icon: "pants", hint: "Trousers, jeans, shorts" },
  shoe: {
    name: "Shoes",
    one: "Shoes",
    folder: "shoes",
    icon: "sneaker",
    hint: "One pair per photo",
    optional: true,
  },
};

export const ORDER = Object.keys(KINDS);

/** A logged outfit is a list of piece ids in this order, "" where nothing was worn. Don't reorder it. */
export const LOG_ORDER = ["top", "bot", "hat", "shoe"];
