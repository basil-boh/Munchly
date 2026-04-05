import DateTimePicker from '@react-native-community/datetimepicker';
import type { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useRef, useState, type ComponentProps } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

type Props = {
  displayText: string;
  pickerValue: Date;
  onCommit: (date: Date) => void;
  minuteInterval?: number;
  is24Hour?: boolean;
  triggerStyle?: StyleProp<ViewStyle>;
  triggerTextStyle?: StyleProp<TextStyle>;
};

/**
 * Time wheel stays open while scrolling; value is applied when the user taps
 * outside the sheet or presses Done (avoids compact/dialog auto-dismiss).
 */
export function TimeModalPicker({
  displayText,
  pickerValue,
  onCommit,
  minuteInterval = 15,
  is24Hour = false,
  triggerStyle,
  triggerTextStyle,
}: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => new Date(pickerValue.getTime()));
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const openModal = () => {
    const next = new Date(pickerValue.getTime());
    setDraft(next);
    draftRef.current = next;
    setOpen(true);
  };

  const closeModal = () => {
    onCommit(new Date(draftRef.current.getTime()));
    setOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={openModal}
        style={[styles.triggerDefault, triggerStyle]}
        accessibilityRole="button"
        accessibilityLabel={`Time ${displayText}`}>
        <Text style={[styles.triggerTextDefault, triggerTextStyle]}>{displayText}</Text>
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={closeModal}
        statusBarTranslucent>
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={closeModal} accessibilityLabel="Dismiss time picker" />
          <View style={styles.sheet}>
            <View style={styles.spinnerClip}>
              <View style={styles.spinnerScaled}>
                <DateTimePicker
                  {...({
                    value: draft,
                    mode: 'time',
                    display: 'spinner',
                    is24Hour,
                    minuteInterval,
                    style: styles.spinnerInner,
                    onChange: (_e: DateTimePickerEvent, date?: Date) => {
                      if (date) {
                        setDraft(date);
                        draftRef.current = date;
                      }
                    },
                  } as ComponentProps<typeof DateTimePicker>)}
                />
              </View>
            </View>
            <Pressable onPress={closeModal} style={styles.doneBtn} accessibilityRole="button">
              <Text style={styles.doneBtnText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  triggerDefault: {
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  triggerTextDefault: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingTop: 10,
    paddingBottom: 6,
    paddingHorizontal: 14,
    marginHorizontal: 20,
    maxWidth: 336,
    width: '100%',
    zIndex: 2,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
  },
  spinnerClip: {
    height: 156,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinnerScaled: {
    transform: [{ scale: 0.92 }],
  },
  spinnerInner: {
    width: 310,
    height: 208,
  },
  doneBtn: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E8E7E1',
  },
  doneBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F26B38',
  },
});
