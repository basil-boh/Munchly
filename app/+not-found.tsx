import { Text, VStack } from '@gluestack-ui/themed';
import { Link, Stack } from 'expo-router';

import { PrimaryButton, Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Screen>
        <VStack flex={1} justifyContent="center" alignItems="center" px="$6" space="lg">
          <Text fontSize="$xl" fontWeight="$bold" color={ui.text} textAlign="center">
            This screen doesn&apos;t exist.
          </Text>
          <Link href="/" asChild>
            <PrimaryButton>Go to home</PrimaryButton>
          </Link>
        </VStack>
      </Screen>
    </>
  );
}
