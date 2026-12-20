import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loadWardrobe, useStudio } from '../src/store';
import { Icon, ink, line } from '../src/ui';

export default function Layout() {
  const ready = useStudio((s) => s.ready);
  const { bottom } = useSafeAreaInsets();
  useEffect(() => {
    void loadWardrobe();
  }, []);
  if (!ready) return <ActivityIndicator style={{ flex: 1 }} color={ink} />;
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
