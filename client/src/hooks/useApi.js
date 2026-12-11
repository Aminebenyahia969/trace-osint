import { useCallback, useEffect, useRef, useState } from 'react';

// Loads data with fetcher(signal); reloads when deps change or on reload().
// Optional pollMs(data) returns an interval while polling is needed.
export function useApi(fetcher, deps, { pollMs } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [version, setVersion] = useState(0);
  const fetcherRef = useRef(fetcher);
  const pollRef = useRef(pollMs);

  useEffect(() => {
    fetcherRef.current = fetcher;
    pollRef.current = pollMs;
  });

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    let timer = null;

    async function load() {
      try {
        const data = await fetcherRef.current(controller.signal);
        if (controller.signal.aborted) return;

        setState({ data, error: null, loading: false });

        const interval = pollRef.current?.(data);
        if (interval) timer = setTimeout(load, interval);
      } catch (error) {
        if (controller.signal.aborted || error.name === 'AbortError') return;

        setState((current) => ({ ...current, error, loading: false }));

        // Keep polling through transient errors.
        const interval = pollRef.current?.(null);
        if (interval) timer = setTimeout(load, interval * 2);
      }
    }

    load();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  return { ...state, reload };
}


