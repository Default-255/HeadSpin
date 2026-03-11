import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withTiming, 
  runOnJS 
} from 'react-native-reanimated';
import Card from '../components/Card';

const AnimationLayer = ({ animConfig, onFinish }) => {
  const posX = useSharedValue(animConfig.startX);
  const posY = useSharedValue(animConfig.startY);
  const isFaceUp = useSharedValue(animConfig.initialFaceUp);

  useEffect(() => {
    // 1. Start the Slide
    posX.value = withTiming(animConfig.endX, { duration: 600 });
    posY.value = withTiming(animConfig.endY, { duration: 600 }, (finished) => {
      if (finished) runOnJS(onFinish)();
    });

    // 2. Handle Mid-air Flip (e.g., flipping up when hitting discard)
    if (animConfig.shouldFlipMidAir) {
      setTimeout(() => {
        isFaceUp.value = true;
      }, 300);
    }
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    position: 'absolute',
    transform: [{ translateX: posX.value }, { translateY: posY.value }],
    zIndex: 1000,
  }));

  return (
    <Animated.View style={animatedStyle}>
      <Card card={{ ...animConfig.card, isFaceUp: isFaceUp.value }} onPress={() => {}} />
    </Animated.View>
  );
};