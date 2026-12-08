import { usePath } from './lib/router';
import { Home } from './screens/Home';
import { RoomRoute } from './screens/RoomRoute';
import { HowToPlay } from './screens/HowToPlay';

export function App() {
  const path = usePath();
  const m = path.match(/^\/r\/([A-Za-z0-9]{6})\/?$/);
  if (m) return <RoomRoute code={m[1].toUpperCase()} />;
  if (path.startsWith('/how-to-play')) return <HowToPlay page />;
  return <Home />;
}
