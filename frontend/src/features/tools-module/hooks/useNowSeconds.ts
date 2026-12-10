import { useEffect, useState } from 'react';

const tickIntervalMs = 1000;

const currentSeconds = () => Math.floor(Date.now() / 1000);

export function useNowSeconds(enabled: boolean) {
  const [nowSeconds, setNowSeconds] = useState(currentSeconds);

  useEffect(() => {
    if (!enabled) return undefined;
    setNowSeconds(currentSeconds());
    const intervalId = window.setInterval(() => setNowSeconds(currentSeconds()), tickIntervalMs);
    return () => window.clearInterval(intervalId);
  }, [enabled]);

  return nowSeconds;
}
