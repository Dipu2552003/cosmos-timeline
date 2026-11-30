/**
 * Style board — Direction B: "Telemetry".
 * A precise scientific instrument: geometric sans + mono, cool ice on void black,
 * amber signal for "now", bracketed panels, a dense ruler timeline.
 * Static mock (Phase 2.1); not wired to the engine.
 */

import '@fontsource-variable/red-hat-display';
import '@fontsource-variable/red-hat-mono';
import './telemetry.css';
import { sup, type BoardData } from './boardData';
import { BoardSwitcher } from './BoardSwitcher';

const pct = (p: number) => `${(p * 100).toFixed(3)}%`;

export function BoardTelemetry({ data }: { data: BoardData }) {
  const { now, era, object, track, epochs, ticks, playhead } = data;
  return (
    <div className="tm" aria-label="Style board B — Telemetry">
      <div className="tm-frame" aria-hidden>
        <span className="tm-corner tm-c-tl" />
        <span className="tm-corner tm-c-tr" />
        <span className="tm-corner tm-c-bl" />
        <span className="tm-corner tm-c-br" />
      </div>
      <div className="tm-reticle" aria-hidden>
        <span>FOV 55°</span>
      </div>

      <header className="tm-top">
        <div className="tm-brand">
          <span className="tm-logo">UTT</span>
          <div>
            <h1>Universe Through Time</h1>
            <p>
              <i className="tm-live" aria-hidden /> Live · frame UNIVERSE · comoving
            </p>
          </div>
        </div>
        <button className="tm-search" type="button">
          <span className="tm-search-icon" aria-hidden>
            ⌕
          </span>
          <span>Query object or epoch</span>
          <kbd>Ctrl K</kbd>
        </button>
      </header>

      <section className="tm-telemetry" aria-label="Current state">
        <p className="tm-label">Cosmic time</p>
        <p className="tm-hero">
          <span className="tm-hero-prefix">T+</span>
          {now.gyr.toFixed(2)}
          <span className="tm-hero-unit">Gyr</span>
        </p>
        <dl className="tm-grid">
          <div>
            <dt>Redshift z</dt>
            <dd>{now.z.toFixed(3)}</dd>
          </div>
          <div>
            <dt>T cmb</dt>
            <dd>
              {now.temperatureK.toFixed(2)}
              <small> K</small>
            </dd>
          </div>
          <div>
            <dt>Scale a</dt>
            <dd>{now.a.toFixed(4)}</dd>
          </div>
          <div>
            <dt>H(z)</dt>
            <dd>
              {now.hubble.toFixed(1)}
              <small>
                {' '}
                km s{sup(-1)} Mpc{sup(-1)}
              </small>
            </dd>
          </div>
          <div>
            <dt>Field</dt>
            <dd>
              {now.scale}
              <small> comoving</small>
            </dd>
          </div>
        </dl>
        <div className="tm-phase">
          <p className="tm-label">Phase</p>
          <p className="tm-phase-name">{era.title}</p>
          <p className="tm-phase-note">{era.deck}</p>
        </div>
      </section>

      <aside className="tm-target" aria-label={`Target: ${object.name}`}>
        <div className="tm-target-head">
          <span>Target lock</span>
          <span className="tm-sample">Sample data</span>
        </div>
        <h3>{object.name}</h3>
        <p className="tm-aliases">{object.aliases.join('  /  ')}</p>
        <div className="tm-chips">
          <span className="tm-chip tm-chip-obs" title="Observed">
            OBS
          </span>
          <span className="tm-chip">{object.type}</span>
        </div>
        <table className="tm-table">
          <tbody>
            {object.facts.map(([k, v]) => (
              <tr key={k}>
                <th scope="row">{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="tm-context">{object.context}</p>
        <p className="tm-sources">SRC · {object.sources.join(' · ')}</p>
      </aside>

      <footer className="tm-timeline">
        <div className="tm-controls">
          <button type="button" aria-label="Reverse">
            ◀◀
          </button>
          <button type="button" className="tm-play" aria-label="Play">
            ▶
          </button>
          <button type="button" aria-label="Faster">
            ▶▶
          </button>
          <span className="tm-rate">
            <span className="tm-label">Rate</span>1.00 Gyr/s
          </span>
        </div>
        <div
          className="tm-ruler"
          role="slider"
          aria-label="Cosmic time"
          aria-valuetext={`${now.gyr.toFixed(2)} billion years`}
        >
          {track.segments.map((s, i) => (
            <span
              key={s.id}
              className="tm-seg"
              style={{ left: pct(track.boundaries[i]!), width: pct(s.width) }}
            >
              <span>{s.label}</span>
              <em>{s.scale === 'log' ? 'LOG' : 'LIN'}</em>
            </span>
          ))}
          {epochs.map((e) =>
            e.endPosition !== undefined ? (
              <span
                key={`${e.id}-range`}
                className={`tm-range${e.uncertain ? ' is-uncertain' : ''}`}
                style={{ left: pct(e.position), width: pct(e.endPosition - e.position) }}
                title={e.label}
              />
            ) : null,
          )}
          {epochs
            .filter((e) => e.key || e.endPosition === undefined)
            .map((e) => (
              <span
                key={e.id}
                className={`tm-epoch${e.key ? '' : ' is-minor'}`}
                style={{ left: pct(e.position) }}
                title={e.label}
              >
                {e.key && <span>{e.short}</span>}
              </span>
            ))}
          <span className="tm-baseline" />
          {ticks.map((t, i) => (
            <span
              key={i}
              className={`tm-tick${t.major ? ' is-major' : t.label ? ' is-labelled' : ''}`}
              style={{ left: pct(t.position) }}
            >
              {t.label && <span>{t.label}</span>}
            </span>
          ))}
          <span className="tm-playhead" style={{ left: pct(playhead.position) }}>
            <span className="tm-flag">T+{now.gyr.toFixed(2)}</span>
          </span>
        </div>
      </footer>

      <BoardSwitcher current="telemetry" />
    </div>
  );
}
