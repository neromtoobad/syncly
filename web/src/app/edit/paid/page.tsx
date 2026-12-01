import type { Metadata } from 'next';

// Where Bachs sends an owner after paying for their domain. The editor tab they came from carries on by itself,
// so this page never needs (or shows) their private editor link.
export const metadata: Metadata = { title: 'Payment', robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ cancelled?: string }> }) {
  const { cancelled } = await searchParams;
  return (
    <main className="sedit-msg">
      <div className="card pad">
        {cancelled ? <>
          <h1>Payment cancelled</h1>
          <p className="muted">Nothing was charged. Close this tab and go back to your site editor whenever you’re ready.</p>
        </> : <>
          <h1>Payment received</h1>
          <p className="muted">Close this tab and go back to your site editor. It picks up the payment by itself within a minute, then shows the records to add for your domain. If the editor isn’t open any more, open it again from the link in your delivery email.</p>
        </>}
      </div>
    </main>
  );
}
