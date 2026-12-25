// What a name being typed would mean, asked of the hub while it is typed (`check`, ask.js): a
// moment after the last key, only the newest name's answer counting.
const PAUSE_MS = 200;

/** Calls `onState` with {pending: true, typed} at once when the name changes, then with {answer},
 *  {failure}, or {empty: true} for no name. `check(name, signal)` gives the answer. */
export function watchName(input, check, onState) {
  let newest = new AbortController(), timer;
  async function run({ signal }) {
    const name = input.value.trim();
    if (!name) return onState({ empty: true });
    const state = await check(name, signal).then((answer) => ({ answer }), (failure) => ({ failure }));
    if (!signal.aborted) onState(state);
  }
  function start(pause, typed) {
    stop();
    newest = new AbortController();
    onState({ pending: true, typed });
    timer = setTimeout(run, pause, newest);
  }
  function stop() {
    clearTimeout(timer);
    newest.abort();
  }
  const typed = () => start(PAUSE_MS, true);
  input.addEventListener("input", typed);
  start(0, false);
  return {
    again: () => start(0, false),
    stop: () => { stop(); input.removeEventListener("input", typed); },
  };
}
