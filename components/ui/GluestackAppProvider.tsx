import { config, componentsConfig, gluestackUIConfig } from '@gluestack-ui/config';
import { OverlayProvider } from '@gluestack-ui/overlay';
import { ToastProvider } from '@gluestack-ui/toast';
import { StyledProvider } from '@gluestack-style/react';
import type { ReactNode } from 'react';

/** Same object as package `config` export; recomputed if Metro ever yields a partial import. */
const gluestackThemeConfig =
  config?.tokens != null ? config : { ...gluestackUIConfig, components: componentsConfig };

/**
 * Lock to light mode so Gluestack themed components match the app’s white surfaces and orange CTAs.
 */
export function GluestackAppProvider({ children }: { children: ReactNode }) {
  return (
    <StyledProvider config={gluestackThemeConfig} colorMode="light">
      <OverlayProvider>
        <ToastProvider>{children}</ToastProvider>
      </OverlayProvider>
    </StyledProvider>
  );
}
