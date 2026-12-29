import { renameSeries, type Settings } from '../lib/storage';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
}

/** The series names the editor offers in its dropdown. */
export default function SeriesSettings({ settings, onChange }: Props) {
  const d = settings.drive;
  const store = (series: string[]) => onChange({ ...settings, drive: { ...d, series } });
  const taken = (name: string) => d.series.some((x) => x.toLowerCase() === name.toLowerCase());

  const add = () => {
    const name = prompt('New series name')?.trim();
    if (!name) return;
    if (taken(name)) { alert(`“${name}” is already in the list.`); return; }
    store([...d.series, name]);
  };

  const rename = async (old: string) => {
    const name = prompt('Rename series', old)?.trim();
    if (!name || name === old) return;
    if (name.toLowerCase() !== old.toLowerCase() && taken(name)) { alert(`“${name}” is already in the list.`); return; }
    store(d.series.map((x) => (x === old ? name : x)));
    await renameSeries(old, name);
  };

  const remove = async (name: string) => {
    if (!confirm(`Remove “${name}” from the list? Scripts in it will have no series.`)) return;
    store(d.series.filter((x) => x !== name));
    await renameSeries(name, undefined);
  };

  const move = (i: number, by: number) => {
    const list = [...d.series];
    const [item] = list.splice(i, 1);
    list.splice(i + by, 0, item);
    store(list);
  };

  return (
    <div className="series-settings">
      {d.series.length === 0
        ? <p className="muted small">No series yet. Add one here, or choose “New series…” in a script.</p>
        : (
          <ul className="preset-list">
            {d.series.map((name, i) => (
              <li key={name}>
                <span>{name}</span>
                {i > 0 && <button type="button" aria-label={`Move ${name} up`} onClick={() => move(i, -1)}>Up</button>}
                <button type="button" onClick={() => rename(name)}>Rename</button>
                <button type="button" className="danger" onClick={() => remove(name)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      <button type="button" className="chip add" onClick={add}>＋ Add series</button>
      <p className="muted small">Renaming a series updates your scripts. A Drive folder that’s already made keeps its name.</p>
    </div>
  );
}
