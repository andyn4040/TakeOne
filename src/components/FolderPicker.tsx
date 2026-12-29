import { useEffect, useState } from 'react';
import { listFolders, listSharedDrives, type DriveItem } from '../lib/drive';
import { NeedsSignIn } from '../lib/google';

interface Props {
  onPick: (folder: { id: string; name: string }) => void;
  onClose: () => void;
  onNeedsSignIn: () => void;
}

/** Browses My Drive and shared drives, one folder level at a time. */
export default function FolderPicker({ onPick, onClose, onNeedsSignIn }: Props) {
  // path[0] is the top level (My Drive + shared drives).
  const [path, setPath] = useState<DriveItem[]>([]);
  const [items, setItems] = useState<DriveItem[] | null>(null);
  const [error, setError] = useState('');
  const here = path[path.length - 1];

  useEffect(() => {
    setItems(null);
    setError('');
    const load = here
      ? listFolders(here.id)
      : listSharedDrives().then((d) => [{ id: 'root', name: 'My Drive' }, ...d]).catch(() => [{ id: 'root', name: 'My Drive' }]);
    load.then(setItems).catch((e) => {
      if (e instanceof NeedsSignIn) onNeedsSignIn();
      else setError((e as Error).message);
    });
  }, [here, onNeedsSignIn]);

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <strong>Choose a folder</strong>
          <button className="text-btn" onClick={onClose}>Cancel</button>
        </div>
        <div className="crumbs">
          <button className="text-btn" onClick={() => setPath([])}>Drives</button>
          {path.map((p, i) => (
            <span key={p.id}>› <button className="text-btn" onClick={() => setPath(path.slice(0, i + 1))}>{p.name}</button></span>
          ))}
        </div>
        <ul className="folder-list">
          {items === null && !error && <li className="muted">Loading…</li>}
          {error && <li className="notice err">{error}</li>}
          {items?.length === 0 && <li className="muted">No folders here.</li>}
          {items?.map((f) => (
            <li key={f.id}>
              <button onClick={() => setPath([...path, f])}>
                <span className="folder-ico" aria-hidden>▸</span>{f.name}
              </button>
            </li>
          ))}
        </ul>
        {here && (
          <button className="primary wide" onClick={() => onPick({ id: here.id, name: here.name })}>
            Use “{here.name}”
          </button>
        )}
      </div>
    </div>
  );
}
