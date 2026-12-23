// One socket to the hub, kept for as long as the page wants it. A socket that drops comes back
// after a wait that doubles up to half a minute, at once when the tab is shown again (a phone
// closes it in the background), and at once when the browser is back on a network. `online` only
// speeds it up: it says nothing of the hub, so the wait stays for every other drop.
export const FIRST_WAIT_MS = 1000;
export const LONGEST_WAIT_MS = 30_000;

/** Calls opened() each time a socket opens and received(data) for each message. Returns its stop. */
export function keepSocket(url, { opened, received }) {
  const listening = new AbortController();
  let socket = null;
  let wait = FIRST_WAIT_MS;
  let retry = 0;

  // Ends what there is, a pending wait or a socket in any state, with no retry of its own.
  function drop() {
    clearTimeout(retry);
    if (!socket) return;
    socket.onclose = null;
    socket.close();
  }

  function connect() {
    drop();
    socket = new WebSocket(url);
    socket.onopen = () => {
      wait = FIRST_WAIT_MS;
      opened();
    };
    socket.onmessage = ({ data }) => received(data);
    socket.onclose = () => {
      retry = setTimeout(connect, wait);
      wait = Math.min(wait * 2, LONGEST_WAIT_MS);
    };
  }

  const { signal } = listening;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && socket.readyState === WebSocket.CLOSED) connect();
  }, { signal });
  // A socket from before the network dropped can say it is open for minutes though nothing comes
  // through it any more, so whatever its state it is replaced, not trusted.
  window.addEventListener("online", () => {
    wait = FIRST_WAIT_MS; // a first try can be too early (no DNS yet): the next is soon, not in 30 s
    connect();
  }, { signal });
  connect();

  return () => {
    listening.abort();
    drop();
  };
}
