/**
 * A tiny message board, so views don't have to import each other.
 *
 *   refresh   something changed: redraw what is on screen
 *   rebuild   the list of pieces changed (optional: id of the piece to show)
 *   go        open a view by name
 */
const listeners = {};

export function on(event, listener) {
  (listeners[event] ||= []).push(listener);
}

export function emit(event, ...details) {
  for (const listener of listeners[event] || []) listener(...details);
}
