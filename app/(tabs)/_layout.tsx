import { NativeTabs } from 'expo-router/unstable-native-tabs';

import { ui } from '@/components/ui/theme';

const Icon = NativeTabs.Trigger.Icon;
const Label = NativeTabs.Trigger.Label;

export default function TabLayout() {
  return (
    <NativeTabs iconColor={{ default: ui.textMuted, selected: ui.accent }}>
      <NativeTabs.Trigger name="(marketplace)">
        <Label>Marketplace</Label>
        <Icon sf={{ default: 'house', selected: 'house.fill' }} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="sell">
        <Label>Sell</Label>
        <Icon sf={{ default: 'camera', selected: 'camera.fill' }} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="location">
        <Label>Location</Label>
        <Icon sf={{ default: 'location', selected: 'location.fill' }} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(profile)">
        <Label>Profile</Label>
        <Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
