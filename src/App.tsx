import { useCallback, useEffect, useState } from 'react';
import type { Take } from './lib/media';
import { loadSettings, requestPersistence, saveSettings, type Settings } from './lib/storage';
import Home from './screens/Home';
import Editor from './screens/Editor';
import Recorder from './screens/Recorder';
import Review from './screens/Review';
import SettingsScreen from './screens/SettingsScreen';
import DeviceCheck from './screens/DeviceCheck';
import { RETURN_KEY } from './components/DriveSettings';
import { completeSignIn } from './lib/google';
import { resumeWaiting } from './lib/uploads';

export type Route =
  | { name: 'home' }
  | { name: 'edit'; id?: string }
  | { name: 'record'; id: string }
  | { name: 'review'; id: string; take: Take; note?: string }
  | { name: 'settings' }
  | { name: 'check' };

export default function App() {
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [settings, setSettingsState] = useState<Settings>(loadSettings);

  const [banner, setBanner] = useState('');

  useEffect(requestPersistence, []);

  // Coming back from Google sign-in: keep the token, resume waiting uploads,
  // and return to the screen that started it.
  useEffect(() => {
    completeSignIn().then((err) => {
      const back = localStorage.getItem(RETURN_KEY);
      if (back === null && !err) return; // not returning from sign-in
      localStorage.removeItem(RETURN_KEY);
      if (err) setBanner(err);
      else resumeWaiting();
      if (back === 'settings') setRoute({ name: 'settings' });
    });
  }, []);

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
  }, []);

  return (
    <>
      {banner && <div className="banner" onClick={() => setBanner('')}>{banner} <span className="muted">(tap to close)</span></div>}
      {screen()}
    </>
  );

  function screen() {
  switch (route.name) {
    case 'home':
      return <Home go={setRoute} />;
    case 'edit':
      return <Editor id={route.id} settings={settings} setSettings={setSettings} go={setRoute} />;
    case 'record':
      return <Recorder scriptId={route.id} settings={settings} setSettings={setSettings} go={setRoute} />;
    case 'review':
      return <Review take={route.take} scriptId={route.id} note={route.note} settings={settings} go={setRoute} />;
    case 'settings':
      return <SettingsScreen settings={settings} setSettings={setSettings} go={setRoute} />;
    case 'check':
      return <DeviceCheck go={setRoute} />;
  }
  }
}
