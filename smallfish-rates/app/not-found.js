import { Empty, Header } from '@/taillight/ui.jsx';

export const metadata = { title: 'Not found | small fish macro' };

export default function NotFound() {
  return (
    <div className="tl-app">
      <Header title="Not found" />
      <main className="tl-main">
        <Empty title="There is no page at this address">
          The address may have a typo. The rates dashboard is <a href="/">here</a>.
        </Empty>
      </main>
    </div>
  );
}
