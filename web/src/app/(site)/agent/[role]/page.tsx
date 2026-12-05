import type { Metadata } from 'next';
import { AgentPage } from '@/views/Agents.tsx';

export async function generateMetadata({ params }: { params: Promise<{ role: string }> }): Promise<Metadata> {
  const { role } = await params;
  return { title: `${role}.hiresyncly.eth`, description: `Syncly's ${role}: its ENS name, wallet, work record and payment preference.` };
}
export default async function Page({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  return <AgentPage role={role} />;
}
