import { useCallback, useEffect, useState } from 'react';
import type { Take } from './lib/media';
import { loadSettings, requestPersistence, saveSettings, type Settings } from './lib/storage';
import Home from './screens/Home';
import Editor from './screens/Editor';
import Recorder from './screens/Recorder';
import Review from './screens/Review';
import SettingsScreen from './screens/SettingsScreen';
import DeviceCheck from './screens/DeviceCheck';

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

  useEffect(requestPersistence, []);

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
  }, []);

  switch (route.name) {
    case 'home':
      return <Home go={setRoute} />;
    case 'edit':
      return <Editor id={route.id} go={setRoute} />;
    case 'record':
      return <Recorder scriptId={route.id} settings={settings} setSettings={setSettings} go={setRoute} />;
    case 'review':
      return <Review take={route.take} scriptId={route.id} note={route.note} go={setRoute} />;
    case 'settings':
      return <SettingsScreen settings={settings} setSettings={setSettings} go={setRoute} />;
    case 'check':
      return <DeviceCheck go={setRoute} />;
  }
}
