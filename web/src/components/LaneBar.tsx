'use client';
// Shown only on the testnet copy of Syncly (the Arc + Walrus lane): what is test money here and what is real.
import { useApi } from '@/lib.tsx';

export default function LaneBar() {
  const { data } = useApi<{ enabled: boolean; network?: string }>('/api/escrow');
  if (!data?.enabled || data.network !== 'arc-testnet') return null;
  return (
    <div className="lanebar">
      <b>Testnet copy of Syncly.</b> You pay test USDC on Arc testnet, and finished files are sealed on Walrus until you accept. A few jobs a day. The real Syncly is <a href="https://hiresyncly.site">hiresyncly.site</a>.
    </div>
  );
}
