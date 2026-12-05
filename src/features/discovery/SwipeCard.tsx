import { useMemo, useState, type ReactNode } from 'react';
import { Animated, PanResponder, StyleSheet } from 'react-native';

const SWIPE_THRESHOLD = 80;

type SwipeCardProps = {
  children: ReactNode;
  onSwipeLeft: () => void;
  onSwipeRight: () => void;
};

export function SwipeCard({ children, onSwipeLeft, onSwipeRight }: SwipeCardProps) {
  const [translateX] = useState(() => new Animated.Value(0));

  const responder = useMemo(() => {
    const springBack = () => {
      Animated.spring(translateX, {
        toValue: 0,
        useNativeDriver: false,
      }).start();
    };

    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderMove: (_event, gesture) => {
        translateX.setValue(gesture.dx);
      },
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dx > SWIPE_THRESHOLD) {
          onSwipeRight();
          springBack();
        } else if (gesture.dx < -SWIPE_THRESHOLD) {
          onSwipeLeft();
          springBack();
        } else {
          springBack();
        }
      },
      onPanResponderTerminate: springBack,
    });
  }, [translateX, onSwipeLeft, onSwipeRight]);

  return (
    <Animated.View
      style={[styles.container, { transform: [{ translateX }] }]}
      {...responder.panHandlers}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%' },
});
