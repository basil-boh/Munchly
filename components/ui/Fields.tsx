import {
  FormControl,
  FormControlLabel,
  FormControlLabelText,
  Input,
  InputField,
  Textarea,
  TextareaInput,
} from '@gluestack-ui/themed';
import type { ComponentProps } from 'react';

import { ui } from '@/components/ui/theme';

type InputFieldProps = ComponentProps<typeof InputField>;

export function AppTextInput({
  label,
  ...fieldProps
}: { label: string } & InputFieldProps) {
  return (
    <FormControl mb="$4">
      <FormControlLabel mb="$1">
        <FormControlLabelText color={ui.label} fontWeight="$semibold">
          {label}
        </FormControlLabelText>
      </FormControlLabel>
      <Input variant="outline" size="md" borderColor={ui.border} bg={ui.screenBg}>
        <InputField placeholderTextColor={ui.textMuted} color={ui.text} {...fieldProps} />
      </Input>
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
