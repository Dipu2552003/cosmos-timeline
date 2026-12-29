/**
 * Design gallery (Phase 2.8): every Phase 2 component in every state, rendered
 * with the real components and isolated stores, plus the Phase 2 acceptance
 * checklist for sign-off. Route: ?view=gallery (no 3D engine; the phone preview
 * at the end embeds the live main view).
 */

import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { referenceCosmology } from '@/core/cosmology';
import { CosmicTime } from '@/core/time';
import { buildEpochs } from '@/content/epochs';
import { getCachedObjectInfo } from '@/content/objectCatalog';
import { createAppStore, type AppStore } from '@/state/store';
import { tokens } from '@/ui/theme/tokens';
import { contrast, over, parseColor } from '@/ui/theme/contrast';
import { TopBar, TelemetryColumn } from '@/ui/shell/Shell';
import { Timeline } from '@/ui/timeline/Timeline';
import { createTrack, defaultSegments } from '@/ui/timeline/track';
import { FULL_VIEW, makeView, zoomView, type View } from '@/ui/timeline/view';
import { SearchPalette } from '@/ui/search/SearchPalette';
import { InfoPanelView } from '@/ui/panel/InfoPanel';
import { ShortcutsHelp } from '@/ui/help/ShortcutsHelp';
import '@/ui/shell/shell.css';
import './gallery.css';

const noop = () => {};
const AGE = referenceCosmology.ageSeconds;

/** An isolated store at a given cosmic time (seconds since the Big Bang; default: now). */
function makeStore(opts: { seconds?: number; playing?: boolean; rate?: number } = {}): AppStore {
  const s = createAppStore();
  const st = s.getState();
  if (opts.seconds !== undefined) st.setTime(CosmicTime.fromSinceBigBang(opts.seconds, AGE));
  if (opts.rate !== undefined) st.setRate(opts.rate);
  if (opts.playing) st.setPlaying(true);
  st.setStats({ ...st.stats, cameraFrame: 'Universe', cameraDistance: 1.25e26 });
  return s;
}

/** Renders `code spans` in checklist text. */
function Md({ text }: { text: string }) {
  return <>{text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}</>;
}

function Specimen({
  title,
  note,
  height,
  wide = false,
  children,
}: {
  title: string;
  note: string;
  height: number;
  /** Span the full gallery width (components whose layout depends on width). */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <figure className={`gal-spec${wide ? ' is-wide' : ''}`}>
      <figcaption>
        <h3>{title}</h3>
        <p>{note}</p>
      </figcaption>
      <div className="gal-frame" style={{ height }}>
        <div className="shell gal-shell">{children}</div>
      </div>
    </figure>
  );
}

function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="gal-section" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{title}</h2>
      <p className="gal-intro">{intro}</p>
      <div className="gal-grid">{children}</div>
    </section>
  );
}

type CheckRow = [string, string, 'pass' | 'partial' | 'pending', string];

/** Phase 3 (PROJECT.md §16.2), measured on the reference GTX 1060 at 1440 × 900. */
const PHASE3_CHECKLIST: CheckRow[] = [
  [
    '3.A',
    'HDR → bloom → AgX → sRGB with dither; stages switchable',
    'pass',
    'Dev panel (`) toggles; background measured (2, 3, 8) as designed after fixing a double sRGB encoding',
  ],
  [
    '3.B',
    'Depth decision from measurements; no z-fighting 1 mm … 10²⁷ m',
    'pass',
    'Depth lab, nested spheres: reversed-Z leaks 0 px at gaps 10⁻³ and 10⁻⁴ at every scale; log depth leaks at 10⁻⁴ and 15 % at 1 mm. Reversed-Z chosen, log kept as fallback',
  ],
  [
    '3.C',
    'Blackbody colours within tolerance; 5 mag = ×100 flux',
    'pass',
    'stars.test.ts: illuminant A and D65 chromaticity within 0.004',
  ],
  [
    '3.D',
    '≥ 60 fps with ≥ 100k stars (high); ≥ 30 fps (low)',
    'pass',
    '300k stars: 75 fps vsync-locked at high and low (p95 13.4 ms). A slower machine is not yet measured',
  ],
  [
    '3.E',
    'Governor steps down in ~2 s, up with hysteresis, no oscillation',
    'pass',
    'quality.test.ts (9 tests incl. vsync-locked displays, warm-up, back-off); auto holds high live',
  ],
  [
    '3.F',
    'Star shaders valid from 1 m to 10²⁷ m',
    'pass',
    'Depth lab star: identical peak 169 from 1 mm to 10²⁷ m (after lowering a distance clamp that hid stars closer than ~31 km)',
  ],
  ['3.G', 'It looks like space (your sign-off)', 'pass', 'Approved 2026-12-16'],
  ['3.H', '`npm run check` passes; no console errors', 'pass', '131 tests; checked at every step'],
];

const PHASE4_CHECKLIST: CheckRow[] = [
  [
    '4.A',
    'Sun → Milky Way → M31 in under 10 s, no pops, jitter or clipping',
    'pass',
    'Measured in the browser: 3.48 s + 1.63 s = 5.1 s; per-frame step under 25 % of the view scale (unit test)',
  ],
  [
    '4.B',
    'No jitter: still target moves < 0.5 px at any scale',
    'pass',
    'Markers moved 0 px over 60 idle frames at 40 AU, 600 pc, galaxy, Local Group and cosmic scale',
  ],
  [
    '4.C',
    'Re-parenting is seamless (< 10⁻⁹ relative)',
    'pass',
    'pose.test.ts: position and view direction continuous across frame switches; 4 switches in the Sun → galaxy flight',
  ],
  [
    '4.D',
    'Scale-aware free-fly speed (10r → 2r within ×2, planet to galaxy)',
    'pass',
    'Navigation.test.ts: same approach time for a 10⁷ m planet and the Sun; speed model is size-independent by construction',
  ],
  [
    '4.E',
    'Never inside a solid surface',
    'pass',
    'Orbit zoom, full-boost fly-in and go-to all stay outside 1.02 R (unit tests)',
  ],
  [
    '4.F',
    'Go-to 1.5–6 s, interruptible within one frame, reduced motion, back',
    'pass',
    'zoomPan + Navigation tests; live flights 1.6–3.7 s; reduced motion jumps with a fade',
  ],
  [
    '4.G',
    'Mouse, trackpad, touch, keyboard; listed in help; no conflicts',
    'partial',
    'Mouse, wheel and keys verified live; pinch and touch implemented but not tried on a real device',
  ],
  [
    '4.H',
    'Search Enter and "Fly to" for every target; telemetry',
    'pass',
    '12 targets; telemetry shows range, target, speed and mode',
  ],
  ['4.I', 'Navigation < 0.3 ms CPU per frame', 'pass', '0.04 ms per frame measured in the browser'],
  ['4.J', '`npm run check` passes; no console errors', 'pass', '154 tests'],
  ['4.K', 'It feels right (your sign-off)', 'pass', 'Approved 2026-12-19'],
];

const PHASE4_VIEWS: Array<[string, string]> = [
  ['?preset=sun', 'Start at the Sun, then search “Andromeda” and press Enter'],
  ['?preset=local-group', 'Local Group: Milky Way, LMC, M31, M33 markers'],
  ['?preset=local', 'Local stars: Betelgeuse, Pleiades and Orion markers'],
];

const PHASE3_VIEWS: Array<[string, string]> = [
  ['?preset=sun', 'The Sun — limb-darkened disc, contained bloom corona'],
  ['?preset=solar', 'Solar neighbourhood — Milky Way band, star colours'],
  ['?preset=local', 'Local stars (~600 pc)'],
  ['?preset=galaxy', 'Galaxy — 300k procedural stars, bulge + 4 arms'],
  ['?preset=cosmic', 'Cosmic web (test pattern, replaced in Phase 6)'],
  ['?view=depth', 'Depth lab — z-fighting and shader sweep (3.B, 3.F)'],
  ['?view=depth&depth=log', 'Depth lab with forced log depth (comparison)'],
];

const CHECKLIST: CheckRow[] = [
  [
    '2.A',
    'Visual direction chosen; components use tokens only',
    'pass',
    'Telemetry chosen 2026-11-30; `npm run lint:tokens` enforces token-only colours in src/ui',
  ],
  [
    '2.B',
    'Text contrast ≥ 4.5:1 (WCAG AA)',
    'pass',
    'tokens.test.ts; ratios shown in the swatches below',
  ],
  [
    '2.C',
    'Timeline mapping monotonic, round-trips; boundaries marked',
    'pass',
    'track.test.ts, viewTicks.test.ts',
  ],
  [
    '2.D',
    'Every component in all listed states',
    'pass',
    'This page. Hover and drag states are interactive: try them on the main view',
  ],
  [
    '2.E',
    'Keyboard-operable, visible focus, ARIA, reduced motion',
    'partial',
    'All keys verified by automation; a manual screen-reader pass has not been done yet',
  ],
  [
    '2.F',
    'No overflow / overlap at 1440 · 1024 · 768 · 375 px',
    'pass',
    'Verified in the browser for shell, timeline (incl. zoom), search and panel',
  ],
  [
    '2.G',
    'UI < 1 ms per frame while playing',
    'pass',
    'Measured +0.08–0.10 ms/frame (0.07 ms zoomed)',
  ],
  ['2.H', '`npm run check` passes; no console errors', 'pass', 'Checked at every step'],
  ['2.I', 'Your approval of the design', 'pending', 'Review this page and the live main view'],
];

const STATUS_LABEL = { pass: 'Met', partial: 'Partly', pending: 'Your call' } as const;

function CheckTable({ rows }: { rows: CheckRow[] }) {
  return (
    <table className="gal-check">
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Criterion</th>
          <th scope="col">Status</th>
          <th scope="col">Evidence</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([id, what, status, evidence]) => (
          <tr key={id}>
            <td>{id}</td>
            <td>
              <Md text={what} />
            </td>
            <td>
              <span className={`gal-status is-${status}`}>{STATUS_LABEL[status]}</span>
            </td>
            <td>
              <Md text={evidence} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Gallery() {
  const g = useMemo(() => {
    const now = makeStore();
    const presentS = now.getState().timeMax.sinceBigBangS;
    const epochs = buildEpochs(referenceCosmology, presentS);
    const at = (id: string) => epochs.find((e) => e.id === id)!.startS;
    const track = createTrack(defaultSegments(presentS));
    const noonP = track.toPosition(at('cosmic-noon'));
    let nearToday: View = FULL_VIEW;
    for (let i = 0; i < 9; i++) nearToday = zoomView(nearToday, 1, 10);
    return {
      now,
      playing: makeStore({ playing: true, seconds: at('cosmic-noon') }),
      recombination: makeStore({ seconds: at('recombination') }),
      firstStars: makeStore({ seconds: at('first-stars') * 1.5 }),
      earliest: makeStore({ seconds: 1e-36 }),
      noon: makeStore({ seconds: at('cosmic-noon') }),
      reverse: makeStore({ seconds: at('cosmic-noon'), rate: -1e9 * 31557600 }),
      zoomNoon: makeView(noonP - 0.06, 0.12),
      nearToday,
    };
  }, []);

  const andromeda = getCachedObjectInfo('m31')!;
  const sun = getCachedObjectInfo('sun')!;
  const betelgeuse = getCachedObjectInfo('betelgeuse')!;

  return (
    <div className="gal">
      <header className="gal-head">
        <p className="gal-kicker">Phases 2–4 · design, rendering and navigation review</p>
        <h1>Universe Through Time — component gallery</h1>
        <p>
          Real components, isolated state, Telemetry design tokens. Open the{' '}
          <a href="?">live main view</a> to try hover, drag, zoom and playback.
        </p>
        <nav aria-label="Sections">
          {[
            ['phase4', 'Phase 4'],
            ['phase3', 'Phase 3'],
            ['checklist', 'Phase 2 checklist'],
            ['foundations', 'Foundations'],
            ['topbar', 'Top bar'],
            ['telemetry', 'Telemetry'],
            ['timeline', 'Timeline'],
            ['search', 'Search'],
            ['panel', 'Info panel'],
            ['view', 'Help & cinema'],
            ['phone', 'Phone'],
          ].map(([id, label]) => (
            <a key={id} href={`#${id}`}>
              {label}
            </a>
          ))}
        </nav>
      </header>

      <section id="phase4" className="gal-section" aria-labelledby="phase4-h">
        <h2 id="phase4-h">Phase 4 · navigation (PROJECT.md §17.2)</h2>
        <CheckTable rows={PHASE4_CHECKLIST} />
        <h3 className="gal-subhead">Live views</h3>
        <ul className="gal-links">
          {PHASE4_VIEWS.map(([href, label]) => (
            <li key={href}>
              <a href={href}>{label}</a>
            </li>
          ))}
        </ul>
      </section>

      <section id="phase3" className="gal-section" aria-labelledby="phase3-h">
        <h2 id="phase3-h">Phase 3 · core 3D environment (PROJECT.md §16.2)</h2>
        <CheckTable rows={PHASE3_CHECKLIST} />
        <h3 className="gal-subhead">Live views</h3>
        <ul className="gal-links">
          {PHASE3_VIEWS.map(([href, label]) => (
            <li key={href}>
              <a href={href}>{label}</a>
            </li>
          ))}
        </ul>
      </section>

      <section id="checklist" className="gal-section" aria-labelledby="checklist-h">
        <h2 id="checklist-h">Phase 2 acceptance checklist (PROJECT.md §15.2) — approved</h2>
        <CheckTable rows={CHECKLIST} />
      </section>

      <Foundations />

      <Section id="topbar" title="Top bar" intro="Identity, live status, search and help buttons.">
        <Specimen title="Paused" note="Default state." height={90}>
          <TopBar store={g.now} onSearch={noop} onHelp={noop} onDashboard={noop} />
        </Specimen>
        <Specimen title="Playing" note="Amber pulsing live dot." height={90}>
          <TopBar store={g.playing} onSearch={noop} onHelp={noop} onDashboard={noop} />
        </Specimen>
      </Section>

      <Section
        id="telemetry"
        title="Telemetry column"
        intro="Live cosmic state from the reference cosmology; the phase shows provenance and uncertainty."
      >
        <Specimen title="Present day" note="z = 0, T = 2.725 K." height={440}>
          <TelemetryColumn store={g.now} />
        </Specimen>
        <Specimen
          title="Recombination"
          note="Inside a range epoch (Dark ages), scientific notation."
          height={440}
        >
          <TelemetryColumn store={g.recombination} />
        </Specimen>
        <Specimen
          title="First stars"
          note="Uncertain epoch: Modeled + Uncertain chips."
          height={440}
        >
          <TelemetryColumn store={g.firstStars} />
        </Specimen>
        <Specimen
          title="10⁻³⁶ s"
          note="Earliest instant: artistic provenance, extreme exponents."
          height={440}
        >
          <TelemetryColumn store={g.earliest} />
        </Specimen>
      </Section>

      <Section
        id="timeline"
        title="Timeline"
        intro="Segmented ruler, key-epoch jump buttons, playhead flag, playback and zoom controls."
      >
        <Specimen title="Full history" note="Default view at the present." height={170} wide>
          <div className="shell-timeline">
            <Timeline store={g.now} />
          </div>
        </Specimen>
        <Specimen
          title="Playing · reversed"
          wide
          note="Glowing playhead; reverse toggle on."
          height={170}
        >
          <div className="shell-timeline">
            <Timeline store={g.reverse} />
          </div>
        </Specimen>
        <Specimen
          title="Zoomed around cosmic noon"
          wide
          note="Adaptive linear ticks and the overview strip."
          height={190}
        >
          <div className="shell-timeline">
            <Timeline store={g.noon} initialView={g.zoomNoon} />
          </div>
        </Specimen>
        <Specimen
          title="Zoomed near today (×10⁹)"
          wide
          note="Calendar years; flag shows the UTC date."
          height={190}
        >
          <div className="shell-timeline">
            <Timeline store={g.now} initialView={g.nearToday} />
          </div>
        </Specimen>
      </Section>

      <Section
        id="search"
        title="Search palette"
        intro="Opened with / or Ctrl+K. Two panes on wide screens."
      >
        <Specimen title="Suggestions" note="Empty query." height={600} wide>
          <SearchPalette store={g.now} onClose={noop} embedded />
        </Specimen>
        <Specimen
          title="Grouped results"
          wide
          note="“star”: epochs and stars, highlighted matches."
          height={600}
        >
          <SearchPalette store={g.now} onClose={noop} embedded initialQuery="star" />
        </Specimen>
        <Specimen
          title="Alias match"
          note="“ngc 224” finds Andromeda; preview pane."
          height={600}
          wide
        >
          <SearchPalette store={g.now} onClose={noop} embedded initialQuery="ngc 224" />
        </Specimen>
        <Specimen title="No results" note="Hint with examples." height={360} wide>
          <SearchPalette store={g.now} onClose={noop} embedded initialQuery="xyzzy" />
        </Specimen>
      </Section>

      <Section
        id="panel"
        title="Info panel"
        intro="Every state of the object panel, including those sample data never triggers."
      >
        <Specimen title="Ready" note="Full sample entry." height={560}>
          <InfoPanelView state={{ status: 'ready', info: andromeda }} onClose={noop} />
        </Specimen>
        <Specimen
          title="Partial data"
          note="Expected fields missing → “not in catalogue”."
          height={560}
        >
          <InfoPanelView state={{ status: 'ready', info: sun }} onClose={noop} />
        </Specimen>
        <Specimen title="Uncertain + time note" note="Viewing T+3.28 Gyr; ± marks." height={560}>
          <InfoPanelView
            state={{ status: 'ready', info: betelgeuse }}
            onClose={noop}
            timeNote="Values describe this object as observed today. You are viewing T+3.28 Gyr; its appearance then is modelled in later phases."
          />
        </Specimen>
        <Specimen
          title="Loading"
          note="Skeleton while catalogue tiles stream (Phase 8)."
          height={300}
        >
          <InfoPanelView state={{ status: 'loading', id: 'ngc-4472' }} onClose={noop} />
        </Specimen>
        <Specimen title="Error" note="Unknown object." height={300}>
          <InfoPanelView
            state={{
              status: 'error',
              id: 'ngc-9999',
              message: 'No catalogue entry for "ngc-9999"',
            }}
            onClose={noop}
          />
        </Specimen>
      </Section>

      <Section
        id="view"
        title="Help and cinema"
        intro="Keyboard shortcuts overlay (?) and the cinema-mode hint (C)."
      >
        <Specimen
          title="Shortcuts overlay"
          note="Generated from the shortcut list."
          height={600}
          wide
        >
          <ShortcutsHelp
            onClose={noop}
            autoHide
            onAutoHide={noop}
            quality="auto"
            onQuality={noop}
            embedded
          />
        </Specimen>
        <Specimen
          title="Cinema-mode hint"
          note="Shown briefly when the interface hides."
          height={140}
        >
          <p className="shell-cinema-hint gal-static">
            Cinema mode · press <kbd>C</kbd> or <kbd>Esc</kbd> to show the interface
          </p>
        </Specimen>
      </Section>

      <section id="phone" className="gal-section" aria-labelledby="phone-h">
        <h2 id="phone-h">Phone width (375 px), live</h2>
        <p className="gal-intro">
          The real main view in a 375 × 760 frame (starts its own 3D view). The interface auto-hides
          after 5 s without activity — move the pointer over the frame to bring it back.
        </p>
        <iframe className="gal-phone" src="?" title="Main view at phone width" loading="lazy" />
      </section>
    </div>
  );
}

function Foundations() {
  const c = tokens.color;
  const voidC = parseColor(c.void);
  const panelOnVoid = over(parseColor(c.panel), voidC);
  const swatches: Array<[string, string]> = [
    ['void', c.void],
    ['panel', c.panel],
    ['text', c.text],
    ['text2', c.text2],
    ['text3', c.text3],
    ['signal', c.signal],
    ['danger', c.danger],
    ['line', c.line],
    ['lineStrong', c.lineStrong],
  ];
  const isText = (n: string) => ['text', 'text2', 'text3', 'signal', 'danger'].includes(n);
  return (
    <section id="foundations" className="gal-section" aria-labelledby="foundations-h">
      <h2 id="foundations-h">Foundations</h2>
      <p className="gal-intro">
        Tokens from <code>ui/theme/tokens.ts</code>. Contrast ratios are computed against the void
        and against a panel over the void (WCAG AA for text: 4.5).
      </p>
      <div className="gal-swatches">
        {swatches.map(([name, value]) => (
          <div key={name} className="gal-swatch">
            <span className="gal-chip" style={{ background: value }} />
            <strong>{name}</strong>
            <code>{value}</code>
            {isText(name) && (
              <span className="gal-ratio">
                {contrast(parseColor(value), voidC).toFixed(1)} : 1 void ·{' '}
                {contrast(parseColor(value), panelOnVoid).toFixed(1)} : 1 panel
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="gal-type">
        {(Object.entries(tokens.size) as Array<[string, string]>).map(([k, v]) => (
          <p key={k} style={{ fontSize: v }}>
            <span className="gal-type-label">
              {k} · {v}
            </span>{' '}
            {k === 'hero' ? <span className="gal-mono">13.8</span> : 'Cosmic noon · T+3.28 Gyr'}
          </p>
        ))}
        <p className="gal-mono">Red Hat Mono — 0123456789 × 10⁻³⁶ s · z 1090 · 2974 K</p>
      </div>
    </section>
  );
}
