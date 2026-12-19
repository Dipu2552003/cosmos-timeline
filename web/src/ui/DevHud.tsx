/**
 * Phase 1 developer HUD — a diagnostic panel, not the final design (Phase 2).
 */

import { useStore } from 'zustand';
import { Cosmology } from '@/core/cosmology';
import { CosmicTime } from '@/core/time';
import {
  DAY,
  fmt,
  formatCosmicTime,
  formatDistance,
  GYR,
  JULIAN_YEAR,
  KYR,
  MYR,
} from '@/core/units';
import { PROVENANCE_LABEL } from '@/layers/Layer';
import type { AppStore } from '@/state/store';
import type { ViewPreset } from '@/engine/Engine';
import type { QualityMode } from '@/engine/quality';

/** Playback rates in simulated seconds per real second. */
const RATES: ReadonlyArray<readonly [number, string]> = [
  [1, '1 s/s (real time)'],
  [DAY, '1 day/s'],
  [JULIAN_YEAR, '1 yr/s'],
  [KYR * JULIAN_YEAR, '1 kyr/s'],
  [MYR * JULIAN_YEAR, '1 Myr/s'],
  [1e8 * JULIAN_YEAR, '100 Myr/s'],
  [GYR * JULIAN_YEAR, '1 Gyr/s'],
];

/** Absolute error: µm/mm below a metre, astronomical units above. */
const errorText = (m: number) =>
  m < 1e-3 ? `${fmt(m * 1e6, 2)} µm` : m < 1 ? `${fmt(m * 1e3, 2)} mm` : formatDistance(m, 2);

/** Error relative to the viewing distance (what matters on screen). */
const relText = (err: number, dist: number) => (dist > 0 ? `${fmt(err / dist, 2)} rel` : '—');

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="row">
      <span className="k">{k}</span>
      <span className="v">{v}</span>
    </div>
  );
}

export function DevHud({ store, presets }: { store: AppStore; presets: readonly ViewPreset[] }) {
  const time = useStore(store, (s) => s.time);
  const playing = useStore(store, (s) => s.playing);
  const rate = useStore(store, (s) => s.rate);
  const stats = useStore(store, (s) => s.stats);
  const qualityMode = useStore(store, (s) => s.qualityMode);
  const toggles = useStore(store, (s) => s.renderToggles);
  const act = store.getState();
  const { cosmology: cosmo, timeMin, timeMax } = act;
  const age = cosmo.ageSeconds;

  const logMin = Math.log10(timeMin.years);
  const logMax = Math.log10(timeMax.years);
  const st = cosmo.stateAtSeconds(time.sinceBigBangS);
  const nearPresent = Math.abs(time.sinceEpochS) < 1e4 * JULIAN_YEAR;

  const jumps: ReadonlyArray<readonly [CosmicTime, string]> = [
    [timeMin, '10⁻³⁶ s'],
    [CosmicTime.fromSinceBigBang(1, age), '1 s'],
    [
      CosmicTime.fromYearsSinceBigBang(cosmo.timeAtScaleFactor(Cosmology.aFromZ(1090)), age),
      'Recombination',
    ],
    [
      CosmicTime.fromYearsSinceBigBang(cosmo.timeAtScaleFactor(Cosmology.aFromZ(20)), age),
      'z = 20',
    ],
    [CosmicTime.fromYearsSinceBigBang(cosmo.timeAtScaleFactor(Cosmology.aFromZ(2)), age), 'z = 2'],
    [timeMax, 'Today'],
  ];

  return (
    <aside className="hud">
      <header>
        <h1>Universe Through Time</h1>
        <p>Phase 1 · precision lab</p>
      </header>

      <section>
        <h2>Cosmic time</h2>
        <Row k="t" v={formatCosmicTime(time.years, 4)} />
        {nearPresent && (
          <Row
            k="date (UTC)"
            v={new Date(time.toUnixMs()).toISOString().replace('T', ' ').slice(0, 19)}
          />
        )}
        <Row k="z" v={fmt(Math.abs(st.redshift) < 1e-6 ? 0 : st.redshift, 4)} />
        <Row k="a" v={fmt(st.scaleFactor, 4)} />
        <Row k="T" v={`${fmt(st.temperatureK, 4)} K`} />
        <Row k="H" v={`${fmt(st.hubbleKmSMpc, 4)} km/s/Mpc`} />
        <Row k="D(a)" v={fmt(st.growth, 3)} />
        <input
          aria-label="Cosmic time (log scale)"
          type="range"
          min={0}
          max={1000}
          value={Math.round(((Math.log10(time.years) - logMin) / (logMax - logMin)) * 1000)}
          onChange={(e) =>
            act.setTimeYears(10 ** (logMin + (Number(e.target.value) / 1000) * (logMax - logMin)))
          }
        />
        <div className="buttons">
          <button onClick={act.togglePlaying}>{playing ? 'Pause' : 'Play'}</button>
          <button onClick={act.reverse}>{rate < 0 ? '◀ Reverse' : 'Forward ▶'}</button>
          <select
            aria-label="Playback rate"
            value={Math.abs(rate)}
            onChange={(e) => act.setRate(Math.sign(rate || 1) * Number(e.target.value))}
          >
            {RATES.map(([r, l]) => (
              <option key={r} value={r}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="buttons">
          {jumps.map(([jt, l]) => (
            <button key={l} onClick={() => act.setTime(jt)}>
              {l}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2>Camera</h2>
        <Row k="frame" v={stats.cameraFrame} />
        <Row k="distance" v={formatDistance(stats.cameraDistance)} />
        <Row k="mode" v={stats.navMode} />
        <Row k="focus" v={stats.focusId ?? '—'} />
        <Row
          k="last switch"
          v={stats.lastReparent ? `${stats.lastReparent} (#${stats.reparentCount})` : '—'}
        />
        <div className="buttons">
          {presets.map((p) => (
            <button key={p.id} onClick={() => act.requestPreset(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2>Precision (probe vertex)</h2>
        <Row k="probe distance" v={formatDistance(stats.probeDistance)} />
        <Row
          k="floating origin"
          v={`${errorText(stats.floatingOriginError)} (${relText(stats.floatingOriginError, stats.probeDistance)})`}
        />
        <Row
          k="naive float32"
          v={`${errorText(stats.naiveGlobalError)} (${relText(stats.naiveGlobalError, stats.probeDistance)})`}
        />
      </section>

      <section>
        <h2>Render</h2>
        <Row k="depth" v={stats.depthMode ?? '—'} />
        <Row k="quality tier" v={stats.qualityTier} />
        <div className="buttons">
          <select
            aria-label="Quality mode"
            value={qualityMode}
            onChange={(e) => act.setQualityMode(e.target.value as QualityMode)}
          >
            <option value="auto">Quality: auto</option>
            <option value="high">Quality: high</option>
            <option value="medium">Quality: medium</option>
            <option value="low">Quality: low</option>
          </select>
          <button onClick={() => act.setRenderToggles({ bloom: !toggles.bloom })}>
            Bloom {toggles.bloom ? 'on' : 'off'}
          </button>
          <button onClick={() => act.setRenderToggles({ toneMapping: !toggles.toneMapping })}>
            Tone map {toggles.toneMapping ? 'AgX' : 'off'}
          </button>
        </div>
      </section>

      <section>
        <h2>Layers</h2>
        {stats.layers.map((l) => (
          <div className="row" key={l.id} title={l.error}>
            <span className="k">
              {l.label} <em>{PROVENANCE_LABEL[l.provenance]}</em>
            </span>
            <span className="v">
              {l.state === 'ready' ? `${Math.round(l.visibility * 100)}%` : l.state}
            </span>
          </div>
        ))}
      </section>

      {stats.loopError && (
        <section className="error" role="alert">
          <h2>Engine error</h2>
          <p>{stats.loopError}</p>
        </section>
      )}

      <footer>
        {stats.fps.toFixed(0)} fps · {stats.frameMs.toFixed(1)} ms CPU · drag to orbit · wheel to
        zoom · WASD to fly · {cosmo.params.name}
      </footer>
    </aside>
  );
}
