import React, { useEffect } from 'react';
import { StyleSheet, View, Dimensions } from 'react-native';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withTiming, 
  runOnJS 
} from 'react-native-reanimated';
import Card from './Card';

const { width, height } = Dimensions.get('window');

// Mock coordinates for your Android layout
const COORDS = {
  DECK: { x: width * 0.2, y: height * 0.45 },
  CENTER: { x: width * 0.45, y: height * 0.45 },
  DISCARD: { x: width * 0.7, y: height * 0.45 },
  PLAYER_HAND: [
    { x: width * 0.2, y: height * 0.75 },
    { x: width * 0.45, y: height * 0.75 },
    { x: width * 0.7, y: height * 0.75 },
  ],
  BOT_HAND: [
    { x: width * 0.2, y: height * 0.15 },
    { x: width * 0.45, y: height * 0.15 },
    { x: width * 0.7, y: height * 0.15 },
  ]
};

const AnimationOverlay = ({ event }) => {
  const posX = useSharedValue(COORDS.DECK.x);
  const posY = useSharedValue(COORDS.DECK.y);
  const isFaceUp = useSharedValue(false);

  useEffect(() => {
    if (!event) return;

    // 1. Set Starting Point
    if (event.type === 'DRAW') {
      posX.value = COORDS.DECK.x;
      posY.value = COORDS.DECK.y;
    } else if (event.type === 'SWAP_REPLACE') {
      posX.value = COORDS.CENTER.x;
      posY.value = COORDS.CENTER.y;
    }

    // 2. Execute Slide
    let target = COORDS.CENTER;
    if (event.type === 'SWAP_REPLACE') target = COORDS.PLAYER_HAND[event.handIdx];
    if (event.to && event.to.includes('BOT_HAND')) {
        const idx = parseInt(event.to.split('_').pop());
        target = COORDS.BOT_HAND[idx];
    }

    posX.value = withTiming(target.x, { duration: 500 });
    posY.value = withTiming(target.y, { duration: 500 }, (finished) => {
      if (finished && event.onFinish) {
        runOnJS(event.onFinish)();
      }
    });

    // 3. Handle Flip Logic
    isFaceUp.value = event.card?.isFaceUp || false;

  }, [event]);

  const animatedStyle = useAnimatedStyle(() => ({
    position: 'absolute',
    left: 0,
    top: 0,
    transform: [{ translateX: posX.value }, { translateY: posY.value }],
    zIndex: 9999,
  }));

  if (!event) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={animatedStyle}>
        <Card card={{ ...event.card, isFaceUp: isFaceUp.value }} onPress={() => {}} />
      </Animated.View>
    </View>
  );
};

export default AnimationOverlay;