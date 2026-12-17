// The control channel is a stream: the PC writes one JSON object per line, and a channel
// message may hold part of a line or several. This gathers whole lines from the messages as they
// come, text or bytes (UTF-8, a character cut between two messages included).

/** Returns a function that takes each message and calls `onLine` with every line it completes. */
export function lineReader(onLine) {
  const decoder = new TextDecoder();
  let held = "";
  return (message) => {
    held += typeof message === "string" ? message : decoder.decode(message, { stream: true });
    const lines = held.split("\n");
    held = lines.pop();
    for (const line of lines) if (line.trim()) onLine(line);
  };
}
