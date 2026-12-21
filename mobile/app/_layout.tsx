import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, AppState, Platform } from 'react-native';
import { useStudio, update } from '../src/store';
import { endpoint } from '../src/service';
import { Offline, PendingClosure } from '../src/LibraryPages';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { restore, watchTabs, checkDevice, useAuth, dismissWelcome } from '../src/auth';
import { Login } from '../src/Login';
import { AccountPanel } from '../src/Account';
import { Icon, ink, line } from '../src/ui';

export default function Layout() {
  const { account, loading, welcome } = useAuth();
  const offline = useStudio((s) => s.offline);
  const { bottom } = useSafeAreaInsets();
  useEffect(() => {
    void restore();
    const stop = watchTabs();
    const tick = () => {
      if (AppState.currentState === 'active') void checkDevice();
    };
    const timer = setInterval(tick, 30000);
    const disconnected = () => {
      if (useAuth.getState().account) update({ offline: true });
    };
    if (Platform.OS === 'web') {
      if (location.origin === endpoint && 'serviceWorker' in navigator)
        void navigator.serviceWorker.register('/offline.js').catch(() => {});
      window.addEventListener('online', tick);
      window.addEventListener('offline', disconnected);
    }
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkDevice();
    });
    return () => {
      stop?.();
      clearInterval(timer);
      if (Platform.OS === 'web') {
        window.removeEventListener('online', tick);
        window.removeEventListener('offline', disconnected);
      }
      listener.remove();
    };
  }, []);
  if (loading) return <ActivityIndicator style={{ flex: 1 }} color={ink} />;
  if (!account) return <Login />;
  if (account.deleteAt) return <PendingClosure deadline={account.deleteAt} />;
  if (offline) return <Offline />;
  if (welcome) return <AccountPanel account={account} welcome close={dismissWelcome} />;
  return (
    <>
      <StatusBar style="dark" />
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: 'white' },
          tabBarHideOnKeyboard: true,
          tabBarActiveTintColor: ink,
          tabBarInactiveTintColor: '#85868b',
          tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
          tabBarStyle: {
            height: 64 + bottom,
            paddingBottom: bottom + 6,
            paddingTop: 5,
            borderTopColor: line,
            elevation: 0,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'AI 搭配',
            tabBarIcon: ({ color, focused }) => (
              <Icon name="star" color={String(color)} fill={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="wardrobe"
          options={{
            title: '衣橱',
            tabBarIcon: ({ color }) => <Icon name="ward" color={String(color)} />,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: '我的',
            tabBarIcon: ({ color }) => <Icon name="user" color={String(color)} />,
          }}
        />
      </Tabs>
    </>
  );
}
