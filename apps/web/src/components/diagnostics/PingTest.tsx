import { useState } from 'react';

import { measureLatency, type RealtimeSocket } from '../../services/realtime.ts';
import { useConnectionStore } from '../../stores/connection-store.ts';
import { Button } from '../ui/button.tsx';

export function PingTest({ socket }: { socket: RealtimeSocket }) {
  const isConnected = useConnectionStore((state) => state.status === 'connected');
  const [result, setResult] = useState('Not run');
  const [isRunning, setIsRunning] = useState(false);

  const run = async () => {
    setIsRunning(true);
    try {
      setResult(`Pong received in ${Math.round(await measureLatency(socket))} ms`);
    } catch (error) {
      setResult(`Failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="flex items-center gap-3 text-sm">
      <Button variant="outline" disabled={!isConnected || isRunning} onClick={() => void run()}>
        Send ping
      </Button>
      <span role="status" aria-label="Ping result">
        {result}
      </span>
    </div>
  );
}
