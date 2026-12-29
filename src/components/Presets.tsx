import { useState } from 'react';
import {
  applyPreset, loadPresets, matchingPreset, presetValues, savePresets, type Preset, type Settings,
} from '../lib/storage';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  /** Full = the Settings screen: also update, rename and delete. */
  manage?: boolean;
}

/** Named teleprompter setups: tap to apply, save the current one under a name. */
export default function Presets({ settings, onChange, manage }: Props) {
  const [presets, setPresets] = useState<Preset[]>(loadPresets);
  const active = matchingPreset(settings, presets);

  const store = (list: Preset[]) => { setPresets(list); savePresets(list); };

  const saveNew = () => {
    const name = prompt('Name this setup (e.g. "Front cam close", "Walk-through")')?.trim();
    if (!name) return;
    const existing = presets.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (!confirm(`Replace “${existing.name}” with the current settings?`)) return;
      store(presets.map((p) => (p.id === existing.id ? { ...p, values: presetValues(settings) } : p)));
      return;
    }
    const id = crypto.randomUUID?.() ?? String(Date.now());
    store([...presets, { id, name, values: presetValues(settings) }]);
  };

  return (
    <div className="presets">
      <div className="preset-chips">
        {presets.map((p) => (
          <button key={p.id} type="button" className={'chip' + (active?.id === p.id ? ' on' : '')}
            onClick={() => onChange(applyPreset(settings, p))}>
            {p.name}
          </button>
        ))}
        <button type="button" className="chip add" onClick={saveNew}>＋ Save current</button>
      </div>
      {manage && presets.length > 0 && (
        <ul className="preset-list">
          {presets.map((p) => (
            <li key={p.id}>
              <span className={active?.id === p.id ? 'on' : ''}>{p.name}</span>
              <button type="button" onClick={() => {
                if (confirm(`Overwrite “${p.name}” with the current settings?`)) {
                  store(presets.map((x) => (x.id === p.id ? { ...x, values: presetValues(settings) } : x)));
                }
              }}>Update</button>
              <button type="button" onClick={() => {
                const name = prompt('Rename preset', p.name)?.trim();
                if (name) store(presets.map((x) => (x.id === p.id ? { ...x, name } : x)));
              }}>Rename</button>
              <button type="button" className="danger" onClick={() => {
                if (confirm(`Delete preset “${p.name}”?`)) store(presets.filter((x) => x.id !== p.id));
              }}>Delete</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
