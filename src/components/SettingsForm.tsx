import type { Settings } from '../lib/storage';
import Presets from './Presets';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  /** Compact = the in-recording panel: teleprompter look only. */
  compact?: boolean;
}

const COLORS = ['#ffffff', '#fff6c2', '#b8f5c8', '#9fd8ff'];

export default function SettingsForm({ settings: s, onChange, compact }: Props) {
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...s, [key]: value });

  return (
    <div className="settings-form">
      <Presets settings={s} onChange={onChange} manage={!compact} />
      <label className="row">
        <span>Text size</span>
        <input type="range" min={14} max={120} value={s.fontSize} onChange={(e) => set('fontSize', +e.target.value)} />
        <output>{s.fontSize}</output>
      </label>
      <label className="row">
        <span>Text width</span>
        <input type="range" min={30} max={100} value={s.textWidth} onChange={(e) => set('textWidth', +e.target.value)} />
        <output>{s.textWidth}%</output>
      </label>
      <label className="row">
        <span>Left / right</span>
        <input type="range" min={-35} max={35} value={s.textShift} onChange={(e) => set('textShift', +e.target.value)} />
        <output>{s.textShift > 0 ? `→ ${s.textShift}` : s.textShift < 0 ? `← ${-s.textShift}` : 'center'}</output>
      </label>
      <label className="row">
        <span>Reading line</span>
        <input type="range" min={0} max={70} value={s.guideOffset}
          onChange={(e) => { const g = +e.target.value; onChange({ ...s, guideOffset: g, windowHeight: Math.max(s.windowHeight, g + 10) }); }} />
        <output>{s.guideOffset}%</output>
      </label>
      <label className="row">
        <span>Window height</span>
        <input type="range" min={15} max={100} value={s.windowHeight}
          onChange={(e) => { const h = +e.target.value; onChange({ ...s, windowHeight: h, guideOffset: Math.min(s.guideOffset, h - 10) }); }} />
        <output>{s.windowHeight}%</output>
      </label>
      <label className="row">
        <span>Backdrop</span>
        <input type="range" min={0} max={90} value={Math.round(s.overlayOpacity * 100)} onChange={(e) => set('overlayOpacity', +e.target.value / 100)} />
        <output>{Math.round(s.overlayOpacity * 100)}%</output>
      </label>
      <div className="row">
        <span>Text color</span>
        <div className="swatches">
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Text color ${c}`} className={'swatch' + (s.textColor === c ? ' on' : '')}
              style={{ background: c }} onClick={() => set('textColor', c)} />
          ))}
        </div>
      </div>
      <label className="row">
        <span>Highlight phrase</span>
        <input type="checkbox" checked={s.highlight} onChange={(e) => set('highlight', e.target.checked)} />
      </label>

      <div className="row">
        <span>Scrolling</span>
        <div className="seg">
          <button type="button" className={s.mode === 'speech' ? 'on' : ''} onClick={() => set('mode', 'speech')}>Follow voice</button>
          <button type="button" className={s.mode === 'fixed' ? 'on' : ''} onClick={() => set('mode', 'fixed')}>Fixed speed</button>
        </div>
      </div>
      {s.mode === 'fixed' && (
        <label className="row">
          <span>Speed</span>
          <input type="range" min={80} max={240} step={5} value={s.wpm} onChange={(e) => set('wpm', +e.target.value)} />
          <output>{s.wpm} wpm</output>
        </label>
      )}

      {!compact && (
        <>
          <div className="row">
            <span>Countdown</span>
            <div className="seg">
              {([0, 3, 5] as const).map((n) => (
                <button key={n} type="button" className={s.countdown === n ? 'on' : ''} onClick={() => set('countdown', n)}>
                  {n === 0 ? 'Off' : `${n}s`}
                </button>
              ))}
            </div>
          </div>
          <label className="row">
            <span>Mirror front preview</span>
            <input type="checkbox" checked={s.mirrorPreview} onChange={(e) => set('mirrorPreview', e.target.checked)} />
          </label>
          <label className="row">
            <span>Save front-camera videos mirrored <small className="muted">flipped after each take</small></span>
            <input type="checkbox" checked={s.mirrorRecording} onChange={(e) => set('mirrorRecording', e.target.checked)} />
          </label>
          <label className="row">
            <span>Speech language</span>
            <select value={s.lang} onChange={(e) => set('lang', e.target.value)}>
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="es-US">Español (US)</option>
              <option value="es-MX">Español (MX)</option>
              <option value="vi-VN">Tiếng Việt</option>
            </select>
          </label>
        </>
      )}
    </div>
  );
}
