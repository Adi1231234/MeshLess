// Which entries are selected, as Explorer selects them: a click picks one, Ctrl adds or drops one,
// Shift picks the run from the anchor (the last one clicked) to it, and the arrows move the focus
// with the same keys. Entries are their names, `order` the names as the rows show them; each
// function gives a new state {selected: Set, anchor, focus}.

export const empty = () => ({ selected: new Set(), anchor: null, focus: null });

/** Only `name` selected. */
export const only = (name) => ({ selected: new Set([name]), anchor: name, focus: name });

/** `name` added to the selection, or dropped from it. */
export function toggle(state, name) {
  const selected = new Set(state.selected);
  if (!selected.delete(name)) selected.add(name);
  return { selected, anchor: name, focus: name };
}

/** The run from the anchor to `name` selected, with what was selected before when `add`. */
export function extend(state, order, name, add = false) {
  const anchor = order.includes(state.anchor) ? state.anchor : name;
  const [from, to] = [order.indexOf(anchor), order.indexOf(name)].sort((a, b) => a - b);
  const run = order.slice(from, to + 1);
  return { selected: new Set(add ? [...state.selected, ...run] : run), anchor, focus: name };
}

export const all = (state, order) => ({ ...state, selected: new Set(order) });

/** The focus moved to `index` (clamped): it selects alone, extends with `shift`, or moves alone
 *  with `ctrl`, as the arrows do. */
export function moveTo(state, order, index, { shift = false, ctrl = false } = {}) {
  if (!order.length) return state;
  const name = order[Math.max(0, Math.min(order.length - 1, index))];
  if (shift) return extend(state, order, name, ctrl);
  if (ctrl) return { ...state, focus: name };
  return only(name);
}

/** What is left of `state` once the folder holds only `order` (listed again, after a change). */
export function kept(state, order) {
  const there = (name) => order.includes(name);
  return {
    selected: new Set([...state.selected].filter(there)),
    anchor: there(state.anchor) ? state.anchor : null,
    focus: there(state.focus) ? state.focus : null,
  };
}
