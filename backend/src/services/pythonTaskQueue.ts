let tail: Promise<void> = Promise.resolve();

/** Run memory-heavy Python jobs one at a time on small single-instance hosts. */
export function withPythonTask<T>(task: () => Promise<T>): Promise<T> {
  const current = tail.then(task);
  tail = current.then(() => undefined, () => undefined);
  return current;
}
