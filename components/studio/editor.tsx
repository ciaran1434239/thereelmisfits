import { Studio } from 'sanity';
import config from '../../sanity.config';

export default function Editor() {
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Studio config={config} />
    </div>
  );
}
