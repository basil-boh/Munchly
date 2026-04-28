import {
  FormControl,
  FormControlLabel,
  FormControlLabelText,
  Input,
  InputField,
  Textarea,
  TextareaInput,
} from '@gluestack-ui/themed';
import type { ComponentProps, ReactNode } from 'react';
import {
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { ui } from '@/components/ui/theme';

type InputFieldProps = ComponentProps<typeof InputField>;

const INK = '#1C1917';
const BODY = '#57534E';
const MUTED = '#8B8682';
const HAIRLINE = 'rgba(28, 25, 23, 0.08)';
const FIELD_BG = '#FFFFFF';

// ─────────────────────────────────────────────────────────────────────────────
// Gluestack-based fields (legacy — used by signup/login/family forms)
// ─────────────────────────────────────────────────────────────────────────────

export function AppTextInput({
  label,
  hasError,
  errorMessage,
  ...fieldProps
}: { label: string; hasError?: boolean; errorMessage?: string } & InputFieldProps) {
  const isError = Boolean(hasError || errorMessage);
  return (
    <FormControl mb="$4">
      <FormControlLabel mb="$1">
        <FormControlLabelText color={ui.label} fontWeight="$semibold">
          {label}
        </FormControlLabelText>
      </FormControlLabel>
      <Input
        variant="outline"
        size="md"
        borderColor={isError ? ui.danger : ui.border}
        borderWidth={isError ? 2 : 1}
        bg={ui.screenBg}>
        <InputField placeholderTextColor={ui.textMuted} color={ui.text} {...fieldProps} />
      </Input>
      {errorMessage ? <RNText style={styles.error}>{errorMessage}</RNText> : null}
    </FormControl>
  );
}

export function AppTextArea({
  label,
  minH = 100,
  ...fieldProps
}: { label: string; minH?: number } & ComponentProps<typeof TextareaInput>) {
  return (
    <FormControl mb="$4">
      <FormControlLabel mb="$1">
        <FormControlLabelText color={ui.label} fontWeight="$semibold">
          {label}
        </FormControlLabelText>
      </FormControlLabel>
      <Textarea borderColor={ui.border} bg={ui.screenBg}>
        <TextareaInput
          placeholderTextColor={ui.textMuted}
          multiline
          textAlignVertical="top"
          minHeight={minH}
          color={ui.text}
          px="$3"
          py="$3"
          {...fieldProps}
        />
      </Textarea>
    </FormControl>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Plain-RN fields with inline errors. Use these in new screens — they snap to
// the type scale and render error/helper text below the input. The error
// turns the border red and replaces any helper line.
//
//   <TextField label="Title" value={title} onChangeText={setTitle}
//              error={titleError} placeholder="Product name" />
//
// ─────────────────────────────────────────────────────────────────────────────

export function FormField({
  label,
  error,
  helper,
  children,
  style,
}: {
  label?: string;
  error?: string;
  helper?: string;
  children: ReactNode;
  style?: ComponentProps<typeof View>['style'];
}) {
  return (
    <View style={[styles.fieldRoot, style]}>
      {label ? <RNText style={styles.label}>{label}</RNText> : null}
      {children}
      {error ? (
        <RNText style={styles.error}>{error}</RNText>
      ) : helper ? (
        <RNText style={styles.helper}>{helper}</RNText>
      ) : null}
    </View>
  );
}

export function TextField({
  label,
  error,
  helper,
  containerStyle,
  ...inputProps
}: {
  label?: string;
  error?: string;
  helper?: string;
  containerStyle?: ComponentProps<typeof View>['style'];
} & TextInputProps) {
  return (
    <FormField label={label} error={error} helper={helper} style={containerStyle}>
      <TextInput
        placeholderTextColor={MUTED}
        {...inputProps}
        style={[
          styles.input,
          error ? styles.inputError : null,
          inputProps.style,
        ]}
      />
    </FormField>
  );
}

const styles = StyleSheet.create({
  fieldRoot: {
    marginBottom: 0,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.1,
    color: INK,
    marginBottom: 8,
  },
  input: {
    backgroundColor: FIELD_BG,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    lineHeight: 20,
    color: INK,
    minHeight: 46,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
  },
  inputError: {
    borderColor: ui.danger,
    borderWidth: 1,
  },
  error: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '500',
    color: ui.danger,
    letterSpacing: 0.1,
  },
  helper: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '400',
    color: BODY,
    lineHeight: 17,
  },
});
