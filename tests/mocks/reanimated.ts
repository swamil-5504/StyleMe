/**
 * Minimal stand-in for react-native-reanimated in Jest. Reanimated 4 needs its native worklets runtime,
 * which Jest does not have, and its bundled mock still loads that runtime. Covers only what src/ imports;
 * extend it when a screen starts using more of the API.
 */
import { Image, ScrollView, Text, View } from 'react-native';

class LayoutAnimationMock {
  duration() {
    return this;
  }
  delay() {
    return this;
  }
  springify() {
    return this;
  }
  easing() {
    return this;
  }
}

const Animated = { View, Text, Image, ScrollView, createAnimatedComponent: <T>(c: T) => c };

export default Animated;
export const FadeIn = new LayoutAnimationMock();
export const FadeInDown = new LayoutAnimationMock();
export const FadeOut = new LayoutAnimationMock();
