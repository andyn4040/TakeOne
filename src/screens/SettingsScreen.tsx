import type { Route } from '../App';
import SettingsForm from '../components/SettingsForm';
import DriveSettings from '../components/DriveSettings';
import { DEFAULT_SETTINGS, type Settings } from '../lib/storage';

interface Props {
  settings: Settings;
  setSettings: (s: Settings) => void;
  go: (r: Route) => void;
}

export default function SettingsScreen({ settings, setSettings, go }: Props) {
  return (
    <main className="page night">
      <header className="bar">
        <button className="icon-btn ghost" aria-label="Back to scripts" onClick={() => go({ name: 'home' })}>‹</button>
        <span className="label">Settings</span>
        <button className="link-label" onClick={() => {
          if (confirm('Reset teleprompter and camera settings to the defaults? Presets and Drive stay as they are.')) {
            setSettings({ ...DEFAULT_SETTINGS, drive: settings.drive });
          }
        }}>Reset</button>
      </header>

      <h2 className="section">Teleprompter</h2>
      <SettingsForm settings={settings} onChange={setSettings} />

      <h2 className="section">Google Drive</h2>
      <DriveSettings settings={settings} onChange={setSettings} />

      <button className="wide" onClick={() => go({ name: 'check' })}>Run device check</button>

      <section className="about">
        <h2>Privacy</h2>
        <p>Scripts and settings stay on this phone. TakeOne has no account, no analytics and no server: videos go only where you send them, through the share sheet or to the Google Drive folder you connect.</p>
        <p>Google Drive: TakeOne talks to Google directly from this phone. Its sign-in lasts about an hour and is stored only here; Disconnect removes it.</p>
        <p><b>Following your voice uses Safari’s built-in speech recognition, which is Apple’s dictation service.</b> Apple may process your audio on its servers to turn it into text, under Apple’s privacy terms. TakeOne receives only the text, uses it to find your place, and keeps nothing. Choose <i>Fixed speed</i> to record without speech recognition.</p>
        <h2>Offline</h2>
        <p>Once opened, TakeOne reopens without a connection, and scripts and recording work. Following your voice may need a connection.</p>
      </section>
    </main>
  );
}
