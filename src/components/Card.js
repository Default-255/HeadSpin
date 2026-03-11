import React, { useEffect } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Image } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, interpolate } from 'react-native-reanimated';

const Card = ({ card, onPress, style, backImage }) => {
  const flip = useSharedValue(card?.isFaceUp ? 1 : 0);

  useEffect(() => {
    flip.value = withTiming(card?.isFaceUp ? 1 : 0, { duration: 400 });
  }, [card?.isFaceUp]);

  const frontStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotateY: `${interpolate(flip.value, [0, 1], [180, 360])}deg` }],
      opacity: flip.value < 0.5 ? 0 : 1,
    };
  });

  const backStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotateY: `${interpolate(flip.value, [0, 1], [0, 180])}deg` }],
      opacity: flip.value > 0.5 ? 0 : 1,
    };
  });

  const iconColor = (card?.suit === 'hearts' || card?.suit === 'diamonds') ? '#e74c3c' : '#2c3e50'; 
  const icons = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' };
  
  // Safely define the source outside of the JSX to prevent empty expression errors
  const defaultTexture = require('../../assets/Textures/Deck_texture.png');
  const activeTexture = backImage ? backImage : defaultTexture;

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.9} style={[styles.card, style]}>
      
      <Animated.View style={[styles.face, styles.back, backStyle]}>
        <Image 
          source={activeTexture} 
          style={styles.cardTexture} 
          resizeMode="cover" 
        />
      </Animated.View>
      
      <Animated.View style={[styles.face, styles.front, frontStyle]}>
        <View style={styles.corner}>
          <Text style={[styles.rank, { color: iconColor }]}>{card?.rank}</Text>
          <Text style={{ color: iconColor }}>{icons[card?.suit]}</Text>
        </View>
        <Text style={[styles.suit, { color: iconColor }]}>{icons[card?.suit]}</Text>
      </Animated.View>
      
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: { width: 80, height: 115, margin: 4 },
  face: { ...StyleSheet.absoluteFillObject, borderRadius: 10, backfaceVisibility: 'hidden', elevation: 3, justifyContent: 'center', alignItems: 'center' },
  back: { backgroundColor: '#2c3e50', borderWidth: 2, borderColor: '#f1c40f', overflow: 'hidden' },
  front: { backgroundColor: '#fff' },
  cardTexture: { width: '100%', height: '100%', borderRadius: 8 }, 
  corner: { position: 'absolute', top: 5, left: 5, alignItems: 'center' },
  rank: { fontWeight: 'bold', fontSize: 14 },
  suit: { fontSize: 36 }
});

export default Card;