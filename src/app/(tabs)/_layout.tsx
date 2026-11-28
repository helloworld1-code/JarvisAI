import { Slot } from 'expo-router';

// The home screen has no tab bar: navigation lives in its sidebar (desktop) and slide-out menu (phones).
export default function HomeLayout() {
  return <Slot />;
}
