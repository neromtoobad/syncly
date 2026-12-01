import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Hire from '@/views/Hire.tsx';

const NAMES: Record<string, string> = { website: 'Business Website', 'content-pack': 'Social Media Posts', 'motion-ad': 'Promo Video', 'ad-campaign': 'Ad Campaign', 'ad-launch': 'Ad Campaign', 'product-photos': 'Product Photos', 'get-found': 'Market & Google Report', 'get-customers': 'Get Customers', 'buy-smart': 'Best Price & Seller Check', 'video-ad': 'Video Ad', 'ai-answer-audit': 'AI Answer Audit', 'best-price': 'Best Price Finder', 'vendor-check': 'Check Before You Pay', 'research-brief': 'Market Research', 'find-customers': 'Find Customers', 'money-report': 'Money Report', 'money-desk': 'Money Desk', 'flyers': 'Flyers & Price Lists', 'content-kit': 'Content Kit', 'local-business-finder': 'Local Business Finder', 'lead-list': 'Lead List' };

// The 1 Dec 2026 relaunch merged ten services into five; old links land on the one that does the job now.
const MERGED: Record<string, string> = {
  flyers: 'content-kit', 'product-photos': 'content-kit', 'content-pack': 'content-kit',
  'motion-ad': 'ad-campaign', 'ad-launch': 'ad-campaign',
  'get-found': 'get-customers', 'find-customers': 'get-customers',
  'money-report': 'money-desk', 'buy-smart': 'money-desk',
};

export async function generateMetadata({ params }: { params: Promise<{ service: string }> }): Promise<Metadata> {
  const { service } = await params;
  return { title: `Hire: ${NAMES[service] ?? 'the team'}` };
}

export default async function Page({ params }: { params: Promise<{ service: string }> }) {
  const { service } = await params;
  if (MERGED[service]) redirect(`/hire/${MERGED[service]}`);
  return <Hire service={service} />;
}
