import type { Route } from '../App';
import Icon from './Icon';

/** The floating pill navigation from the reference, for the top-level pages. */
export default function NavBar({ current, go }: { current: 'home' | 'settings' | 'check'; go: (r: Route) => void }) {
  const item = (name: 'home' | 'settings' | 'check', icon: string, label: string) => (
    <button className={'nav-item' + (current === name ? ' on' : '')} aria-label={label} aria-current={current === name ? 'page' : undefined}
      onClick={() => go({ name })}>
      <Icon name={icon} />
      {current === name && <span>{label}</span>}
    </button>
  );
  return (
    <nav className="navbar">
      {item('home', 'home', 'Scripts')}
      {item('settings', 'settings', 'Settings')}
      {item('check', 'check', 'Device check')}
    </nav>
  );
}
