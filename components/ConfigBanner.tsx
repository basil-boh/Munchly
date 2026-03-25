import { Alert, AlertText, VStack } from '@gluestack-ui/themed';

export function ConfigBanner() {
  return (
    <Alert action="warning" variant="solid" mx="$4" mt="$3" mb="$2" rounded="$lg">
      <VStack space="xs" flex={1}>
        <AlertText fontWeight="$bold">Supabase not configured</AlertText>
        <AlertText size="sm">
          Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to your .env, run supabase/schema.sql, then
          restart Expo.
        </AlertText>
      </VStack>
    </Alert>
  );
}
