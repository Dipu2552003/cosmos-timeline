/**
 * Style board — Direction A: "Atlas".
 * An astronomical atlas plate: serif display type, warm parchment on ink, gilt
 * hairlines, catalogue cards. Static mock (Phase 2.1); not wired to the engine.
 */

import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/hanken-grotesk';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './atlas.css';
import { sup, type BoardData } from './boardData';
import { BoardSwitcher } from './BoardSwitcher';

const pct = (p: number) => `${(p * 100).toFixed(3)}%`;

export function BoardAtlas({ data }: { data: BoardData }) {
  const { now, era, object, track, epochs, playhead } = data;
  return (
    <div className="atlas" aria-label="Style board A — Atlas">
      <div className="atlas-grain" aria-hidden />
      {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
        <span key={c} className={`atlas-reg atlas-reg-${c}`} aria-hidden />
      ))}

      <header className="atlas-masthead">
        <p className="atlas-plate">Plate XI · Large-scale structure</p>
        <h1 className="atlas-wordmark">
          Universe <em>through</em> Time
        </h1>
      </header>

      <button className="atlas-search" type="button">
        <span>Search the universe</span>
        <span className="atlas-search-hint">galaxies, stars, epochs</span>
        <kbd>/</kbd>
      </button>

      <section className="atlas-era">
        <p className="atlas-kicker">{era.kicker}</p>
        <h2 className="atlas-era-title">{era.title}</h2>
        <p className="atlas-deck">
          {now.gyr.toFixed(1)} billion years after the Big Bang. {era.deck}
        </p>
        <p className="atlas-readout">
          <span>
            z <b>{now.z.toFixed(2)}</b>
          </span>
          <span>
            T <b>{now.temperatureK.toFixed(2)}</b> K
          </span>
          <span>
            a <b>{now.a.toFixed(3)}</b>
          </span>
          <span>
            H <b>{now.hubble.toFixed(0)}</b> km s{sup(-1)} Mpc{sup(-1)}
          </span>
        </p>
        <div className="atlas-scalebar" aria-label={`Scale bar: 1 Gpc`}>
          <span className="atlas-scalebar-rule" />
          <span className="atlas-scalebar-label">1 Gpc · comoving</span>
        </div>
      </section>

      <aside className="atlas-card" aria-label={`Catalogue entry: ${object.name}`}>
        <div className="atlas-card-head">
          <span>Catalogue entry</span>
          <span className="atlas-sample">Sample data</span>
        </div>
        <h3 className="atlas-card-name">{object.name}</h3>
        <p className="atlas-card-aliases">{object.aliases.join(' · ')}</p>
        <div className="atlas-card-meta">
          <span className="atlas-badge">
            <i aria-hidden />
            Observed
          </span>
          <span className="atlas-card-type">{object.type}</span>
        </div>
        <dl className="atlas-facts">
          {object.facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="atlas-card-context">{object.context}</p>
        <p className="atlas-card-sources">Sources — {object.sources.join(', ')}</p>
      </aside>

      <footer className="atlas-timeline">
        <div className="atlas-controls">
          <button type="button" aria-label="Reverse">
            ◁
          </button>
          <button type="button" className="atlas-play" aria-label="Play">
            ▷
          </button>
          <span className="atlas-rate">1 Gyr / s</span>
        </div>
        <div
          className="atlas-track"
          role="slider"
          aria-label="Cosmic time"
          aria-valuetext={`${now.gyr.toFixed(2)} billion years`}
        >
          {track.segments.map((s, i) => (
            <span
              key={s.id}
              className="atlas-segment-label"
              style={{ left: pct(track.boundaries[i]!), width: pct(s.width) }}
            >
              {s.label}
              {s.scale === 'log' && <em> · log</em>}
            </span>
          ))}
          <span className="atlas-rule" />
          {track.boundaries.map((b) => (
            <span key={b} className="atlas-boundary" style={{ left: pct(b) }} />
          ))}
          {epochs.map((e) =>
            e.endPosition !== undefined ? (
              <span
                key={`${e.id}-range`}
                className={`atlas-epoch-range${e.uncertain ? ' is-uncertain' : ''}`}
                style={{ left: pct(e.position), width: pct(e.endPosition - e.position) }}
                title={e.label}
              />
            ) : null,
          )}
          {epochs
            .filter((e) => e.key)
            .map((e, i) => (
              <span
                key={e.id}
                className={`atlas-epoch ${i % 2 ? 'is-low' : 'is-high'}`}
                style={{ left: pct(e.position) }}
                title={e.label}
              >
                <span>{e.short}</span>
              </span>
            ))}
          {epochs
            .filter((e) => !e.key && e.endPosition === undefined)
            .map((e) => (
              <span
                key={e.id}
                className="atlas-epoch is-minor"
                style={{ left: pct(e.position) }}
                title={e.label}
              />
            ))}
          <span className="atlas-playhead" style={{ left: pct(playhead.position) }}>
            <span className="atlas-playhead-tag">{now.gyr.toFixed(2)} Gyr</span>
          </span>
        </div>
      </footer>

      <BoardSwitcher current="atlas" />
    </div>
  );
}
