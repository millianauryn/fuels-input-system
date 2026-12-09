import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#047857', // light-primary
        tabBarInactiveTintColor: '#475569', // light-on-surface-variant
        tabBarStyle: {
          backgroundColor: '#FFFFFF', // light-surface-container-lowest
          borderTopColor: '#CBD5E1', // light-outline-variant
        },
        tabBarLabelStyle: {
          fontFamily: 'SourceSans3_600SemiBold',
          fontSize: 11,
          lineHeight: 14,
          letterSpacing: 0.2,
        },
      }}
    >
      <Tabs.Screen
        name="beranda"
        options={{
          title: 'Beranda',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home" size={size} color={typeof color === 'string' ? color : undefined} />
          ),
        }}
      />
      <Tabs.Screen
        name="input"
        options={{
          title: 'Input Pengisian',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="add-circle" size={size} color={typeof color === 'string' ? color : undefined} />
          ),
        }}
      />
      <Tabs.Screen
        name="profil"
        options={{
          title: 'Profil Mobil',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="car-outline" size={size} color={typeof color === 'string' ? color : undefined} />
          ),
        }}
      />
    </Tabs>
  );
}
