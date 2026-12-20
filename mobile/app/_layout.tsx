import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, AppState } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { restore, watchTabs, checkDevice, useAuth, dismissWelcome } from '../src/auth';
import { Login } from '../src/Login';
import { AccountPanel } from '../src/Account';
import { Icon, ink, line } from '../src/ui';

export default function Layout() {
  const { account, loading, welcome } = useAuth();
  const { bottom } = useSafeAreaInsets();
  useEffect(() => {
    void restore();
    const stop = watchTabs();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkDevice();
    });
    return () => {
      stop?.();
      listener.remove();
    };
  }, []);
  if (loading) return <ActivityIndicator style={{ flex: 1 }} color={ink} />;
  if (!account) return <Login />;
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
