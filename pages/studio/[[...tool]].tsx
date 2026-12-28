import dynamic from 'next/dynamic';

// Studio requires useEffectEvent. Pages Router uses the project's installed
// React, while Next 15's App Router ships an older React build without it.
const Studio = dynamic(() => import('../../components/studio/editor'), {
  ssr: false,
  loading: () => <p role="status">Loading Studio…</p>,
});

export default function StudioPage() {
  return <Studio />;
}
