import Nav from '@/components/Nav.tsx';
import Footer from '@/components/Footer.tsx';
import Chat from '@/components/Chat.tsx';
import LaneBar from '@/components/LaneBar.tsx';

// Every normal page gets the floating nav, the footer and the chat. The /live stage does not.
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <LaneBar />
      <Nav />
      {children}
      <Footer />
      <Chat />
    </>
  );
}
