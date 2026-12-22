import { ActionSheetIOS, Alert, Platform } from 'react-native';

/** Destructive confirmation with a native alert (browser confirm() in the web preview). */
export function confirmDestructive(title: string, message: string, action: string, onConfirm: () => void): void {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}

export type SheetOption = { label: string; onPress: () => void };

/** A short list of choices: an action sheet on iOS, an alert elsewhere. */
export function chooseOption(title: string, options: SheetOption[]): void {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: [...options.map((o) => o.label), 'Cancel'], cancelButtonIndex: options.length },
      (index) => options[index]?.onPress(),
    );
    return;
  }
  if (Platform.OS === 'web') {
    options[options.length - 1]?.onPress(); // the browser preview has no camera: use the last option (library)
    return;
  }
  Alert.alert(title, undefined, [
    ...options.map((o) => ({ text: o.label, onPress: o.onPress })),
    { text: 'Cancel', style: 'cancel' as const },
  ]);
}
