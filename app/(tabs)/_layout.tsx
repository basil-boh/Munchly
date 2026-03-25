import { NativeTabs } from 'expo-router/unstable-native-tabs';

import { ui } from '@/components/ui/theme';

const Icon = NativeTabs.Trigger.Icon;
const Label = NativeTabs.Trigger.Label;

export default function TabLayout() {
  return (
    <NativeTabs iconColor={{ default: ui.textMuted, selected: ui.accent }}>
      <NativeTabs.Trigger name="(marketplace)">
        <Label>Marketplace</Label>
        <Icon sf="house.fill" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="sell">
        <Label>Sell</Label>
        <Icon sf="camera.fill" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="family">
        <Label>Family</Label>
        <Icon sf="person.3.fill" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(profile)">
        <Label>Profile</Label>
        <Icon sf="person.crop.circle.fill" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
