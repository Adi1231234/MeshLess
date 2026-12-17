// Runs `work` on each item, at most `limit` at a time; the first failure stops starting more and
// is thrown once those running have ended.
export async function pool(items, limit, work) {
  const queue = [...items];
  let failed = null;
  const worker = async () => {
    while (queue.length && !failed) {
      try {
        await work(queue.shift());
      } catch (error) {
        failed ??= { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failed) throw failed.error;
}
