import type { Metadata } from 'next';
import { Agents } from '@/views/Agents.tsx';

export const metadata: Metadata = { title: 'Agents with names', description: 'Every Syncly agent has an ENS name under hiresyncly.eth: its wallet, its work record and how it wants to be paid, read straight from ENS.' };
export default function Page() { return <Agents />; }
