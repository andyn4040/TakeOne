import type { Route } from '../App';
import SettingsForm from '../components/SettingsForm';
import DriveSettings from '../components/DriveSettings';
import SeriesSettings from '../components/SeriesSettings';
import ImportScripts from '../components/ImportScripts';
import { DEFAULT_SETTINGS, type Settings } from '../lib/storage';
import Icon from '../components/Icon';
import NavBar from '../components/NavBar';

interface Props {
  settings: Settings;
  setSettings: (s: Settings) => void;
  go: (r: Route) => void;
}

export default function SettingsScreen({ settings, setSettings, go }: Props) {
  return (
    <main className="page settings">
      <header className="topbar">
        <button className="round" aria-label="Back to scripts" onClick={() => go({ name: 'home' })}><Icon name="back" /></button>
        <span className="topbar-title">Settings</span>
        <button className="soft small-btn" onClick={() => {
          if (confirm('Reset teleprompter and camera settings to the defaults? Presets and Drive stay as they are.')) {
            setSettings({ ...DEFAULT_SETTINGS, drive: settings.drive });
          }
        }}>Reset</button>
      </header>

      <h1 className="page-title">Settings</h1>

      <section className="card">
        <h2 className="card-name">Teleprompter</h2>
        <SettingsForm settings={settings} onChange={setSettings} />
      </section>

      <section className="card">
        <h2 className="card-name">Google Drive</h2>
        <DriveSettings settings={settings} onChange={setSettings} />
      </section>

      <section className="card">
        <h2 className="card-name">Series</h2>
        <SeriesSettings settings={settings} onChange={setSettings} />
      </section>

      <section className="card">
        <h2 className="card-name">Import scripts</h2>
        <ImportScripts settings={settings} onChange={setSettings} onDone={() => go({ name: 'home' })} />
      </section>

      <section className="card about">
        <h2>Privacy</h2>
        <p>Scripts and settings stay on this phone. TakeOne has no account, no analytics and no server: videos go only where you send them, through the share sheet or to the Google Drive folder you connect.</p>
        <p>Google Drive: TakeOne talks to Google directly from this phone. Its sign-in lasts about an hour and is stored only here; Disconnect removes it.</p>
        <p><b>Following your voice uses Safari’s built-in speech recognition, which is Apple’s dictation service.</b> Apple may process your audio on its servers to turn it into text, under Apple’s privacy terms. TakeOne receives only the text, uses it to find your place, and keeps nothing. Choose <i>Fixed speed</i> to record without speech recognition.</p>
        <h2>Offline</h2>
        <p>Once opened, TakeOne reopens without a connection, and scripts and recording work. Following your voice may need a connection.</p>
      </section>

      <NavBar current="settings" go={go} />
    </main>
  );
}
