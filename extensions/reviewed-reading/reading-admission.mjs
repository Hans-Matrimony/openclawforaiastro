// Bounded FIFO admission. A slot is transferred before waking the next caller,
// so new requests cannot overtake queued ones or start duplicate generations.
const queues = new WeakMap();

export function acquireReadingSlot(state, { signal, maxQueued = 0, waitMs = 20_000 } = {}) {
  let queue = queues.get(state);
  if (!queue) {
    queue = [];
    queues.set(state, queue);
  }
  const release = () => {
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      state.active -= 1;
      queue[0]?.finish(true);
    };
  };
  if (signal?.aborted) {
    return Promise.resolve(null);
  }
  if (state.active < 2 && queue.length === 0) {
    state.active += 1;
    return Promise.resolve(release());
  }
  if (queue.length >= maxQueued) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const item = {
      finish(admitted) {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        queue.splice(queue.indexOf(item), 1);
        if (admitted) {
          state.active += 1;
        }
        resolve(admitted ? release() : null);
      },
    };
    const abort = () => item.finish(false);
    const timer = setTimeout(abort, waitMs);
    timer.unref?.();
    queue.push(item);
    signal?.addEventListener("abort", abort, { once: true });
  });
}
