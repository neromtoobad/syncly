'use client';
import Link from 'next/link';
import Logo from '@/components/Logo.tsx';
import { useApi } from '@/lib.tsx';

type Esc = { network?: string; explorer?: string; escrow?: string; vault?: string };

export default function Footer() {
  const esc = useApi<Esc>('/api/escrow').data;
  const lane = esc?.network === 'arc-testnet'; // the Arc + Walrus testnet copy links its own testnet contracts
  return (
    <footer className="foot">
      <div className="foot__in">
        <div className="foot__brand">
          <Logo size={30} light />
          <p>Your business's AI team: a website, ads with a promo video, product photos and posts, new customers and a money report, $3 a job. Pay in naira or USDC, only if you accept. An AI CFO runs the money, inside limits a smart contract on Arc enforces.</p>
        </div>
        <div>
          <h5 className="mono">Hire the team</h5>
          <ul>
            <li><Link href="/#services">Services</Link></li>
            <li><Link href="/#how">How it works</Link></li>
            <li><Link href="/#work">Real work</Link></li>
            <li><Link href="/#pay">Pay in naira or USDC</Link></li>
            <li><Link href="/#questions">Questions</Link></li>
            <li><Link href="/refer">Refer a business, get a free job</Link></li>
          </ul>
        </div>
        <div>
          <h5 className="mono">How Syncly runs</h5>
          <ul>
            <li><Link href="/#cfo">The AI CFO</Link></li>
            <li><Link href="/#money">Follow the money</Link></li>
            <li><Link href="/#team">The team</Link></li>
            <li><Link href="/office">The office</Link></li>
            <li><Link href="/pay">Syncly Pay</Link></li>
          </ul>
        </div>
        <div>
          <h5 className="mono">Proof</h5>
          <ul>
            <li><Link href="/docs">Docs</Link></li>
            <li><a href="/api/cfo">The CFO's signed log</a></li>
            <li><a href="https://github.com/neromtoobad/syncly" target="_blank" rel="noreferrer">Source code</a></li>
          </ul>
        </div>
        <div>
          <h5 className="mono">{lane ? 'On Arc testnet' : 'On Arc'}</h5>
          {lane ? (
          <ul>
            <li><a href={`${esc!.explorer}/address/${esc!.vault}`} target="_blank" rel="noreferrer">SynclyVault ↗</a></li>
            <li><a href={`${esc!.explorer}/address/${esc!.escrow}`} target="_blank" rel="noreferrer">JobEscrow ↗</a></li>
            <li><a href="https://hiresyncly.site">The real Syncly (mainnet)</a></li>
          </ul>
          ) : (
          <ul>
            <li><a href="https://explorer.arc.io/address/0x589e8ec9134777acecb83a9abdf018942ddc9f2b" target="_blank" rel="noreferrer">SynclyVault ↗</a></li>
            <li><a href="https://explorer.arc.io/address/0xde2ca0c975a1f5789f9b79fe578d43ccf417edbd" target="_blank" rel="noreferrer">JobEscrow ↗</a></li>
            <li><a href="https://explorer.arc.io/address/0x7b0530865040dc44a9cc90270396d7c5bcac8f93" target="_blank" rel="noreferrer">InvoiceBook ↗</a></li>
            <li><a href="https://explorer.arc.io/address/0x2d9f8eb4bb30f89a92c5acbee68223ee572f3641" target="_blank" rel="noreferrer">PayVault ↗</a></li>
            <li><a href="/arc">Get USDC on Arc</a></li>
          </ul>
          )}
        </div>
      </div>
      <div className="foot__base mono"><span>© 2026 Syncly</span><span>Settled in USDC on Arc</span></div>
    </footer>
  );
}
