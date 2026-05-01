import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { captureException } from '@/lib/sentry';

type Props = { children: React.ReactNode };
type State = { error: Error | null };

export class RootErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // expo-router's ErrorBoundary handles errors inside the route tree; this
    // catches anything thrown above it (provider init, font loading, etc.).
    console.error('[RootErrorBoundary]', error, info.componentStack);
    captureException(error, {
      source: 'RootErrorBoundary',
      componentStack: info.componentStack,
    });
  }

  reset = () => this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.body}>
          Munchly hit an unexpected error. Please try again. If the problem keeps happening, reach
          out from the Support screen.
        </Text>
        {__DEV__ && <Text style={styles.debug}>{String(this.state.error)}</Text>}
        <Pressable onPress={this.reset} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
    gap: 16,
  },
  title: { fontSize: 20, fontWeight: '600', color: '#111' },
  body: { fontSize: 15, color: '#444', textAlign: 'center', lineHeight: 22, maxWidth: 320 },
  debug: { fontSize: 12, color: '#a00', textAlign: 'center', maxWidth: 320 },
  button: {
    marginTop: 8,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 999,
    backgroundColor: '#111',
  },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
