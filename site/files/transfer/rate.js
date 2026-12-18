// How fast a transfer goes and how long it has left, from its bytes over the last few seconds, so
// the speed follows the line as it changes and a stall shows at once.
const WINDOW = 3000; // ms of samples the speed is taken over
const FIRST = 500; // ms before there is a speed to show

/** A meter: `sample(time, bytes)` (ms, bytes done so far) gives {speed (bytes/s, or null this
 *  early), left(total) (seconds, or null while there is no speed)}. */
export function meter() {
  const samples = [];
  return (time, bytes) => {
    samples.push({ time, bytes });
    while (samples.length > 2 && time - samples[1].time >= WINDOW) samples.shift();
    const [first] = samples;
    const span = time - first.time;
    const speed = span >= FIRST ? ((bytes - first.bytes) * 1000) / span : null;
    const left = (total) => (speed ? Math.max(0, total - bytes) / speed : null);
    return { speed, left };
  };
}
