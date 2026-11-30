import './boards.css';

/** Small neutral control to flip between the two style boards and the dev view. */
export function BoardSwitcher({ current }: { current: 'atlas' | 'telemetry' }) {
  return (
    <nav className="board-switcher" aria-label="Style boards">
      <span>Phase 2.1 style board</span>
      <a href="?view=board-a" aria-current={current === 'atlas' ? 'page' : undefined}>
        A · Atlas
      </a>
      <a href="?view=board-b" aria-current={current === 'telemetry' ? 'page' : undefined}>
        B · Telemetry
      </a>
      <a href="?">Dev view</a>
    </nav>
  );
}
