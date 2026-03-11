import React, { useState, useEffect, useRef, useMemo } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Dimensions, ScrollView, ImageBackground, Image, Switch, PanResponder, Linking, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withTiming, 
  withSpring,
  withRepeat,
  runOnJS, 
  Easing, 
  interpolate,
  interpolateColor,
  FadeIn,
  FadeOut
} from 'react-native-reanimated';
import { DeviceMotion } from 'expo-sensors'; 
import * as Haptics from 'expo-haptics'; 
import { Audio } from 'expo-av'; 
import AsyncStorage from '@react-native-async-storage/async-storage'; 
import { useGameLogic } from '../src/game/GameEngine'; 
import Card from '../src/components/Card'; 

const { width, height } = Dimensions.get('window');

// =====================================================================
// 🎵 GLOBAL AUDIO CONTROLLER 
// =====================================================================
const playSoundEffect = async (type) => {
  try {
    let source;
    switch(type) {
      case 'BUTTON': source = require('../assets/Audio/Button_Press.wav'); break;
      case 'CARD':   source = require('../assets/Audio/Card_Animation.wav'); break;
      case 'END':    source = require('../assets/Audio/Match_End.wav'); break;
      case 'TURN':   source = require('../assets/Audio/Turn_Change.wav'); break;
      default: return;
    }
    const { sound } = await Audio.Sound.createAsync(source, { shouldPlay: true });
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.didJustFinish) sound.unloadAsync();
    });
  } catch (error) {
    console.log("Audio Error: ", error);
  }
};

// =====================================================================
// 🔓 UNLOCKS DATA
// =====================================================================
const DECKS = [
  { id: 'deck1', name: 'Default Deck', req: Infinity, src: require('../assets/Textures/Deck_texture.png') },
  { id: 'deck2', name: 'Red Deck', req: 15, src: require('../assets/Textures/Deck_texture2.png') },
  { id: 'deck3', name: 'Orange Deck', req: 13, src: require('../assets/Textures/Deck_texture3.png') },
  { id: 'deck4', name: 'Green Deck', req: 10, src: require('../assets/Textures/Deck_texture4.png') },
  { id: 'deck5', name: 'Style Deck (Pink)', req: 9, src: require('../assets/Textures/Deck_texture5.png') },
  { id: 'deck6', name: 'Style Deck (Red)', req: 7, src: require('../assets/Textures/Deck_texture6.png') },
  { id: 'deck7', name: 'Style Deck (Yellow)', req: 5, src: require('../assets/Textures/Deck_texture7.png') },
];

// =====================================================================
// 🌟 FLOATING SUITS & GRID LOGIC
// =====================================================================
const EXT_W = width + 100;
const EXT_H = height + 100;
const BG_SUITS = Array.from({ length: 30 }).map((_, i) => ({
  id: i, symbol: ['♥', '♦', '♣', '♠'][i % 4],
  startX: Math.random() * EXT_W, startY: Math.random() * EXT_H,
  size: 15 + Math.random() * 20, duration: 15000 + Math.random() * 20000, 
}));

const FloatingSuit = ({ symbol, startX, startY, size, duration, tiltX, tiltY }) => {
  const progress = useSharedValue(0);
  useEffect(() => { progress.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false); }, []);
  const style = useAnimatedStyle(() => {
    const wrapX = ((((startX + (progress.value * EXT_W)) + (tiltX.value * 80)) % EXT_W) + EXT_W) % EXT_W - 50;
    const wrapY = ((((startY - (progress.value * EXT_H)) + (tiltY.value * 80)) % EXT_H) + EXT_H) % EXT_H - 50;
    return { position: 'absolute', left: 0, top: 0, transform: [{ translateX: wrapX }, { translateY: wrapY }], opacity: 0.15 };
  });
  return <Animated.Text style={[style, { fontSize: size, color: '#f1c40f' }]}>{symbol}</Animated.Text>;
};

const CW = 80;  
const CH = 110; 
const LAYOUT = {
  DECK:    { x: 1.5, y: 9 },  CENTER:  { x: 5.0, y: 9 },  DISCARD: { x: 8.5, y: 9 },  
  PLAYER:  [ { x: 2.8, y: 15 }, { x: 5.0, y: 15 }, { x: 7.2, y: 15 } ],
  BOT:     [ { x: 2.8, y: 4 },  { x: 5.0, y: 4 },  { x: 7.2, y: 4 } ]
};
const gx = (col) => (width / 10) * col;
const gy = (row) => (height / 20) * row;
const pos = (gridPt, z = 10) => ({ position: 'absolute', left: gx(gridPt.x), top: gy(gridPt.y), width: CW, height: CH, transform: [{ translateX: -CW / 2 }, { translateY: -CH / 2 }], justifyContent: 'center', alignItems: 'center', zIndex: z });
const uiPos = (x, y, w, h, z = 10) => ({ position: 'absolute', left: gx(x), top: gy(y), width: w, height: h, transform: [{ translateX: -w / 2 }, { translateY: -h / 2 }], justifyContent: 'center', alignItems: 'center', zIndex: z });
const getPx = (gridPt) => ({ x: gx(gridPt.x), y: gy(gridPt.y) });

// =====================================================================
// ✨ COMPONENTS
// =====================================================================
const FaceDownFoil = ({ tiltX, isDefaultDeck }) => {
  const foilStyle = useAnimatedStyle(() => {
    return { transform: [{ translateX: interpolate(tiltX.value, [-1.5, 1.5], [-120, 120], 'clamp') }, { rotate: '35deg' }] };
  });
  const bgColor = isDefaultDeck ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.4)';
  return <View style={styles.foilClipper} pointerEvents="none"><Animated.View style={[styles.genericFoilGleam, foilStyle, { backgroundColor: bgColor }]} /></View>;
};

const FlippableCard = ({ card, tiltX, onPress, gamePhase, isPlayer, activeDeckSrc, isDefaultDeck }) => {
  const startFaceDown = gamePhase === 'MEMORIZE' && isPlayer && card.isFaceUp;
  const flipAnim = useSharedValue(startFaceDown ? 0 : (card.isFaceUp ? 1 : 0));

  useEffect(() => {
    const timer = setTimeout(() => { flipAnim.value = withTiming(card.isFaceUp ? 1 : 0, { duration: 600, easing: Easing.out(Easing.quad) }); }, 50);
    return () => clearTimeout(timer);
  }, [card.isFaceUp]);

  const frontStyle = useAnimatedStyle(() => ({ ...StyleSheet.absoluteFillObject, transform: [{ rotateY: `${interpolate(flipAnim.value, [0, 1], [180, 0])}deg` }, { perspective: 1000 }], opacity: flipAnim.value >= 0.5 ? 1 : 0 }));
  const backStyle = useAnimatedStyle(() => ({ ...StyleSheet.absoluteFillObject, transform: [{ rotateY: `${interpolate(flipAnim.value, [0, 1], [0, -180])}deg` }, { perspective: 1000 }], opacity: flipAnim.value < 0.5 ? 1 : 0 }));

  return (
    <TouchableOpacity activeOpacity={1} onPress={onPress} style={{ width: '100%', height: '100%' }}>
      <Animated.View style={[backStyle, { justifyContent: 'center', alignItems: 'center' }]} pointerEvents="none">
        <Card card={{ ...card, isFaceUp: false }} backImage={activeDeckSrc} />
        <FaceDownFoil tiltX={tiltX} isDefaultDeck={isDefaultDeck} />
      </Animated.View>
      <Animated.View style={[frontStyle, { justifyContent: 'center', alignItems: 'center' }]} pointerEvents="none">
        <Card card={{ ...card, isFaceUp: true }} backImage={activeDeckSrc} />
      </Animated.View>
    </TouchableOpacity>
  );
};

const DealingSequence = ({ discardCard, onComplete, tiltX, activeDeckSrc, isDefaultDeck }) => {
  const [step, setStep] = useState(0);
  const deckX = useSharedValue(gx(LAYOUT.CENTER.x)); const deckY = useSharedValue(gy(LAYOUT.CENTER.y));

  useEffect(() => {
    const t1 = setTimeout(() => setStep(1), 300);  
    const t2 = setTimeout(() => setStep(2), 1200); 
    const t3 = setTimeout(() => { deckX.value = withTiming(gx(LAYOUT.DECK.x), { duration: 600, easing: Easing.out(Easing.quad) }); deckY.value = withTiming(gy(LAYOUT.DECK.y), { duration: 600, easing: Easing.out(Easing.quad) }); }, 2200); 
    const t4 = setTimeout(() => onComplete(), 3000); 
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4); };
  }, []);

  const deckStyle = useAnimatedStyle(() => ({ position: 'absolute', left: 0, top: 0, width: CW, height: CH, transform: [{ translateX: deckX.value - CW / 2 }, { translateY: deckY.value - CH / 2 }], zIndex: 100 }));

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 500 }]} pointerEvents="none">
      <Animated.View style={deckStyle}>
        <View style={styles.deckStack}>
          <View pointerEvents="none"><Card card={{ isFaceUp: false }} backImage={activeDeckSrc} /></View>
          <FaceDownFoil tiltX={tiltX} isDefaultDeck={isDefaultDeck} />
        </View>
      </Animated.View>
      {step >= 1 && [0, 1, 2].map((i) => (
        <React.Fragment key={`deal-${i}`}>
          <FlyingCard tiltX={tiltX} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultDeck} card={{ isFaceUp: false }} config={{ start: getPx(LAYOUT.CENTER), end: getPx(LAYOUT.PLAYER[i]), faceStart: false, faceEnd: false }} />
          <FlyingCard tiltX={tiltX} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultDeck} card={{ isFaceUp: false }} config={{ start: getPx(LAYOUT.CENTER), end: getPx(LAYOUT.BOT[i]), faceStart: false, faceEnd: false }} />
        </React.Fragment>
      ))}
      {step >= 2 && discardCard && <FlyingCard tiltX={tiltX} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultDeck} card={discardCard} config={{ start: getPx(LAYOUT.CENTER), end: getPx(LAYOUT.DISCARD), faceStart: false, faceEnd: true }} />}
    </View>
  );
};

const FlyingCard = ({ card, config, onFinish, tiltX, activeDeckSrc, isDefaultDeck }) => {
  if (!config) return null;
  const { start, end, faceStart, faceEnd } = config;
  const progress = useSharedValue(0); 

  useEffect(() => {
    playSoundEffect('CARD');
    progress.value = withTiming(1, { duration: 900, easing: Easing.bezier(0.25, 0.1, 0.25, 1) }, (finished) => { if (finished && onFinish) runOnJS(onFinish)(); });
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    position: 'absolute', left: 0, top: 0, width: CW, height: CH,
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [start.x, end.x]) - CW / 2 }, 
      { translateY: interpolate(progress.value, [0, 1], [start.y, end.y]) - CH / 2 }, 
      { rotateY: `${interpolate(progress.value, [0, 1], [faceStart ? 180 : 0, faceEnd ? 180 : 0])}deg` }, 
      { perspective: 1000 }
    ],
    justifyContent: 'center', alignItems: 'center', zIndex: 9999,
  }));

  const frontOpacity = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0, 1], [faceStart ? 180 : 0, faceEnd ? 180 : 0]) >= 90 && interpolate(progress.value, [0, 1], [faceStart ? 180 : 0, faceEnd ? 180 : 0]) <= 270 ? 1 : 0 }));
  const backOpacity = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0, 1], [faceStart ? 180 : 0, faceEnd ? 180 : 0]) < 90 ? 1 : 0 }));

  return (
    <Animated.View style={animatedStyle} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, frontOpacity, { justifyContent: 'center', alignItems: 'center', transform: [{ rotateY: '180deg' }] }]}><Card card={{ ...card, isFaceUp: true }} backImage={activeDeckSrc} /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, backOpacity, { justifyContent: 'center', alignItems: 'center' }]}><Card card={{ ...card, isFaceUp: false }} backImage={activeDeckSrc} />{tiltX && <FaceDownFoil tiltX={tiltX} isDefaultDeck={isDefaultDeck} />}</Animated.View>
    </Animated.View>
  );
};

const CarouselCard = ({ deckItem, index, scrollIndex, tiltX, tiltY, isUnlocked }) => {
  const animStyle = useAnimatedStyle(() => {
    const input = index - scrollIndex.value;
    const tx = interpolate(input, [-1, 0, 1], [-140, 0, 140], 'clamp');
    const sc = interpolate(input, [-1, 0, 1], [0.65, 1, 0.65], 'clamp');
    const rotY = interpolate(input, [-1, 0, 1], [30, 0, -30], 'clamp');
    const op = interpolate(input, [-2, -1, 0, 1, 2], [0, 0.6, 1, 0.6, 0], 'clamp');
    const z = Math.round(interpolate(input, [-1, 0, 1], [1, 100, 1], 'clamp'));
    
    const gyroX = interpolate(input, [-0.5, 0, 0.5], [0, tiltY.value * -20, 0], 'clamp');
    const gyroY = interpolate(input, [-0.5, 0, 0.5], [0, tiltX.value * 20, 0], 'clamp');

    return {
      position: 'absolute',
      transform: [
        { translateX: tx },
        { scale: sc },
        { perspective: 1000 },
        { rotateX: `${gyroX}deg` },
        { rotateY: `${rotY + gyroY}deg` }
      ],
      opacity: op,
      zIndex: z,
    };
  });

  return (
    <Animated.View style={[styles.carouselCard, animStyle]} pointerEvents="none">
       <Image source={deckItem.src} style={styles.carouselImg} />
       <FaceDownFoil tiltX={tiltX} isDefaultDeck={deckItem.id === 'deck1'} />
       {!isUnlocked && (
         <View style={styles.lockOverlay}>
           <Text style={{fontSize: 40}}>🔒</Text>
         </View>
       )}
    </Animated.View>
  );
};

// =====================================================================
// 🎮 MAIN SCREEN
// =====================================================================
export default function HomeScreen() {
  const [vibrationEnabled, setVibrationEnabled] = useState(true); 
  const vibEnabledRef = useRef(true); 

  const { 
    startGame, completeDealing, endMemorizePhase, players, discardPile, deck, drawnCard, 
    gamePhase, currentTurn, animationEvent, selections, activePower, timer, turnTimer, 
    drawFromDeck, discardDrawnCard, swapDrawnCard, handleCardPress, finalizePower, 
    calculateScores, returnToMenu, isPaused, setIsPaused 
  } = useGameLogic(vibrationEnabled); 

  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showUnlocks, setShowUnlocks] = useState(false);
  const [showStats, setShowStats] = useState(false); 
  const [showCredits, setShowCredits] = useState(false); 
  
  const [visualGuide, setVisualGuide] = useState(true);

  const [unlockedDecks, setUnlockedDecks] = useState(['deck1']);
  const [equippedDeck, setEquippedDeck] = useState('deck1');
  const [carouselIndex, setCarouselIndex] = useState(0);
  
  const [stats, setStats] = useState({ wins: 0, losses: 0, bestScore: null, worstScore: null });

  const activeDeckSrc = DECKS.find(d => d.id === equippedDeck)?.src || DECKS[0].src;
  const isDefaultEquipped = equippedDeck === 'deck1';

  const scrollIndex = useSharedValue(0);
  const startScrollIndex = useRef(0);

  const [unlockQueue, setUnlockQueue] = useState([]);
  const [activeNotification, setActiveNotification] = useState(null);
  const notificationY = useSharedValue(-100);

  useEffect(() => {
    const loadData = async () => {
      try {
        const savedUnlocks = await AsyncStorage.getItem('unlockedDecks');
        const savedEquip = await AsyncStorage.getItem('equippedDeck');
        const savedStats = await AsyncStorage.getItem('playerStats'); 
        
        if (savedUnlocks) setUnlockedDecks(JSON.parse(savedUnlocks));
        if (savedEquip) setEquippedDeck(savedEquip);
        if (savedStats) setStats(JSON.parse(savedStats));
      } catch (e) { console.log("Failed to load saved data"); }
    };
    loadData();
  }, []);

  useEffect(() => {
    if (unlockQueue.length > 0 && !activeNotification) {
      const nextUnlock = unlockQueue[0];
      setActiveNotification(nextUnlock);
      setUnlockQueue(q => q.slice(1));
      
      playSoundEffect('BUTTON'); 
      if (vibEnabledRef.current) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      notificationY.value = withTiming(50, { duration: 600, easing: Easing.out(Easing.back()) });
      
      setTimeout(() => {
        notificationY.value = withTiming(-100, { duration: 500 }, () => {
          runOnJS(setActiveNotification)(null);
        });
      }, 3500);
    }
  }, [unlockQueue, activeNotification]);

  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const colorProgress = useSharedValue(0);
  const powerPulse = useSharedValue(0);
  const activePowerSV = useSharedValue(null);
  const lastPowerSV = useSharedValue(null);
  const activeHoverProgress = useSharedValue(0);

  const results = gamePhase === 'END' ? calculateScores() : null;

  useEffect(() => {
    if (gamePhase === 'END' && results) {
      playSoundEffect('END');
      const pScore = results.pScore;

      if (results.winner === 'PLAYER') {
        let newUnlocks = [];
        let updatedUnlocks = [...unlockedDecks];

        DECKS.forEach(deckItem => {
          if (pScore <= deckItem.req && !updatedUnlocks.includes(deckItem.id)) {
            updatedUnlocks.push(deckItem.id);
            newUnlocks.push(deckItem.name);
          }
        });

        if (newUnlocks.length > 0) {
          setUnlockedDecks(updatedUnlocks);
          AsyncStorage.setItem('unlockedDecks', JSON.stringify(updatedUnlocks));
          setUnlockQueue(prev => [...prev, ...newUnlocks]);
        }
      }

      setStats(prev => {
        const newStats = { ...prev };
        if (results.winner === 'PLAYER') newStats.wins += 1;
        if (results.winner === 'BOT') newStats.losses += 1;
        if (newStats.bestScore === null || pScore < newStats.bestScore) newStats.bestScore = pScore;
        if (newStats.worstScore === null || pScore > newStats.worstScore) newStats.worstScore = pScore;
        AsyncStorage.setItem('playerStats', JSON.stringify(newStats));
        return newStats;
      });

    }
  }, [gamePhase]);

  const prevTurn = useRef(currentTurn);
  useEffect(() => {
    if (gamePhase === 'PLAY' && currentTurn !== prevTurn.current) playSoundEffect('TURN');
    prevTurn.current = currentTurn;
  }, [currentTurn, gamePhase]);

  const handleBtnPress = (action) => {
    if (vibEnabledRef.current) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    playSoundEffect('BUTTON');
    if (action) action();
  };

  const handleNextCarousel = () => {
    if (carouselIndex < DECKS.length - 1) {
      handleBtnPress();
      const next = carouselIndex + 1;
      scrollIndex.value = withTiming(next, { duration: 300, easing: Easing.out(Easing.quad) });
      setCarouselIndex(next);
    }
  };

  const handlePrevCarousel = () => {
    if (carouselIndex > 0) {
      handleBtnPress();
      const prev = carouselIndex - 1;
      scrollIndex.value = withTiming(prev, { duration: 300, easing: Easing.out(Easing.quad) });
      setCarouselIndex(prev);
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (evt, gestureState) => Math.abs(gestureState.dx) > 15,
      onPanResponderGrant: () => {
        startScrollIndex.current = scrollIndex.value;
      },
      onPanResponderMove: (evt, gestureState) => {
        const deltaIndex = -gestureState.dx / 180; 
        let newIdx = startScrollIndex.current + deltaIndex;
        newIdx = Math.max(0, Math.min(DECKS.length - 1, newIdx));
        scrollIndex.value = newIdx; 
      },
      onPanResponderRelease: (evt, gestureState) => {
        let snapIdx = Math.round(scrollIndex.value);
        if (gestureState.vx < -0.5) snapIdx = Math.ceil(scrollIndex.value);
        if (gestureState.vx > 0.5) snapIdx = Math.floor(scrollIndex.value);
        snapIdx = Math.max(0, Math.min(DECKS.length - 1, snapIdx));
        
        scrollIndex.value = withTiming(snapIdx, { duration: 300, easing: Easing.out(Easing.quad) });
        runOnJS(setCarouselIndex)(snapIdx);
        
        if (snapIdx !== startScrollIndex.current) {
          runOnJS(handleBtnPress)();
        }
      }
    })
  ).current;

  const equipDeck = async (deckId) => {
    setEquippedDeck(deckId);
    handleBtnPress();
    await AsyncStorage.setItem('equippedDeck', deckId);
  };

  useEffect(() => {
    activePowerSV.value = activePower;
    if (activePower) {
        lastPowerSV.value = activePower;
        if (vibEnabledRef.current) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    activeHoverProgress.value = withTiming(activePower ? 1 : 0, { duration: 400, easing: Easing.out(Easing.quad) });
  }, [activePower]);

  useEffect(() => {
    colorProgress.value = withRepeat(withTiming(3, { duration: 15000, easing: Easing.linear }), -1, true);
    powerPulse.value = withRepeat(withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.ease) }), -1, true);

    // ✨ SPRING PHYSICS FIX: Super smooth 50 FPS polling with responsive spring animations
    if (Platform.OS !== 'web') {
      DeviceMotion.setUpdateInterval(20);
      const subscription = DeviceMotion.addListener((motionData) => {
          if (motionData.rotation) {
              tiltX.value = withSpring(motionData.rotation.gamma, { damping: 15, stiffness: 120, mass: 0.5 });
              tiltY.value = withSpring(motionData.rotation.beta - 1.57, { damping: 15, stiffness: 120, mass: 0.5 });
          }
      });
      return () => { subscription.remove(); };
    }
  }, [gamePhase]);

  const animatedBgColor = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(colorProgress.value, [0, 1, 2, 3], ['#081e36', '#0B132B', '#071A21', '#081e36']) }));
  const animatedLightBgColor = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(colorProgress.value, [0, 1, 2, 3], ['#1b3a5c', '#1f305c', '#173645', '#1b3a5c']) }));
  
  const parallaxBackground = useAnimatedStyle(() => ({ transform: [{ translateX: tiltX.value * -25 }, { translateY: tiltY.value * -25 }] }));
  const parallaxForeground = useAnimatedStyle(() => ({ width: '100%', alignItems: 'center', transform: [{ translateX: tiltX.value * 25 }, { translateY: tiltY.value * 25 }] }));
  const hologramShine = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(tiltX.value, [-1.5, 1.5], [-250, 250], 'clamp') }, { rotate: '35deg' }] }));

  const notificationStyle = useAnimatedStyle(() => ({ transform: [{ translateY: notificationY.value }] }));

  const activeDiscardStyle = useAnimatedStyle(() => {
    const hoverVal = activeHoverProgress.value;
    const translateYBase = interpolate(powerPulse.value, [0, 1], [-15, -25]);
    const shadowDistBase = interpolate(powerPulse.value, [0, 1], [10, 20]);
    return {
      width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center',
      transform: [ { scale: 1 }, { translateY: hoverVal * translateYBase }, { rotateX: `${hoverVal * (tiltY.value * -15)}deg` }, { rotateY: `${hoverVal * (tiltX.value * 15)}deg` } ],
      shadowColor: '#000', shadowOffset: { width: hoverVal * shadowDistBase, height: hoverVal * shadowDistBase }, shadowOpacity: hoverVal * 0.7, shadowRadius: 1, elevation: hoverVal * 20, zIndex: hoverVal > 0 ? 100 : 1,
    };
  });

  const discardFoilOuterStyle = useAnimatedStyle(() => ({
    position: 'absolute', width: CW + 8, height: CH + 16, borderRadius: 12, overflow: 'hidden', opacity: activeHoverProgress.value, justifyContent: 'center', alignItems: 'center'
  }));

  const discardFoilStyle = useAnimatedStyle(() => {
    const powerToUse = activePowerSV.value || lastPowerSV.value;
    let foilColor = 'rgba(255, 255, 255, 0.9)'; 
    if (powerToUse === 'KING') foilColor = 'rgba(255, 50, 50, 0.9)'; 
    else if (powerToUse === 'SPY') foilColor = 'rgba(241, 196, 15, 0.9)'; 
    return { position: 'absolute', top: -50, bottom: -50, width: 60, backgroundColor: foilColor, transform: [{ translateX: interpolate(tiltX.value, [-1.5, 1.5], [-120, 120], 'clamp') }, { rotate: '35deg' }] };
  });

  const onCardClick = (pIdx, cIdx) => {
    if (gamePhase === 'REVEAL' || gamePhase === 'END' || gamePhase === 'DEALING' || isPaused) return; 
    if (vibEnabledRef.current && Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (activePower || gamePhase === 'MEMORIZE') { handleCardPress(pIdx, cIdx); return; }
    if (drawnCard) swapDrawnCard(pIdx, cIdx);
  };

  const getAnimConfig = (type, isPlayer, handIndex) => {
    const targetHand = isPlayer ? LAYOUT.PLAYER[handIndex] : LAYOUT.BOT[handIndex];
    switch (type) {
      case 'DRAW': return { start: getPx(LAYOUT.DECK), end: getPx(LAYOUT.CENTER), faceStart: false, faceEnd: isPlayer };
      case 'DISCARD_FROM_CENTER': return { start: getPx(LAYOUT.CENTER), end: getPx(LAYOUT.DISCARD), faceStart: isPlayer, faceEnd: true };
      case 'SWAP_IN': return { start: getPx(LAYOUT.CENTER), end: getPx(targetHand), faceStart: isPlayer, faceEnd: false };
      case 'SWAP_OUT': return { start: getPx(targetHand), end: getPx(LAYOUT.DISCARD), faceStart: false, faceEnd: true };
      default: return null;
    }
  };

  const uniqueKey = useMemo(() => { return animationEvent ? `${animationEvent.type}-${Date.now()}` : 'idle'; }, [animationEvent]);

  const renderGhosts = () => {
    if (!animationEvent) return null;
    const { type, onFinish, card, inbound, outbound, cardA, cardB, from, to, handIdx } = animationEvent;
    const isPlayer = currentTurn === 0;

    if (type === 'DRAW' || type === 'DISCARD_FROM_CENTER') return <FlyingCard tiltX={tiltX} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultEquipped} key={uniqueKey} card={card} config={getAnimConfig(type, isPlayer, 0)} onFinish={onFinish} />;
    if (type === 'SWAP_REPLACE' || type === 'BOT_SWAP') {
      const actorIsPlayer = type === 'SWAP_REPLACE'; 
      return (
        <>
          <FlyingCard tiltX={tiltX} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultEquipped} key={`${uniqueKey}-in`} card={inbound} config={getAnimConfig('SWAP_IN', actorIsPlayer, handIdx)} onFinish={() => {}} />
          <FlyingCard tiltX={tiltX} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultEquipped} key={`${uniqueKey}-out`} card={outbound} config={getAnimConfig('SWAP_OUT', actorIsPlayer, handIdx)} onFinish={onFinish} />
        </>
      );
    }
    if (type === 'REARRANGE' || type === 'KING_SWAP') {
        const startPt = from.pIdx === 0 ? LAYOUT.PLAYER[from.cIdx] : LAYOUT.BOT[from.cIdx];
        const endPt = to.pIdx === 0 ? LAYOUT.PLAYER[to.cIdx] : LAYOUT.BOT[to.cIdx];
        const configA = { start: getPx(startPt), end: getPx(endPt), faceStart: cardA.isFaceUp, faceEnd: cardA.isFaceUp };
        const configB = { start: getPx(endPt), end: getPx(startPt), faceStart: cardB.isFaceUp, faceEnd: cardB.isFaceUp };
        return (
          <>
            <FlyingCard tiltX={tiltX} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultEquipped} key={`${uniqueKey}-A`} card={cardA} config={configA} onFinish={() => {}} />
            <FlyingCard tiltX={tiltX} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultEquipped} key={`${uniqueKey}-B`} card={cardB} config={configB} onFinish={onFinish} />
          </>
        );
    }
    return null;
  };

  const showDeckGuide = visualGuide && gamePhase === 'PLAY' && currentTurn === 0 && !drawnCard && !activePower && !isPaused;
  const showPlayerHandGuide = visualGuide && !isPaused && (gamePhase === 'MEMORIZE' || (gamePhase === 'PLAY' && currentTurn === 0 && !!drawnCard && !activePower) || activePower === 'PEEK' || activePower === 'KING');
  const showBotHandGuide = visualGuide && !isPaused && (activePower === 'SPY' || activePower === 'KING');
  const showDiscardGuide = visualGuide && !isPaused && (gamePhase === 'PLAY' && currentTurn === 0 && !!drawnCard && !activePower);

  const getStatusText = () => {
    if (gamePhase === 'MEMORIZE') return "Memorize your cards";
    if (gamePhase === 'PLAY') {
      if (currentTurn === 1) return "Bot is playing";
      if (currentTurn === 0) {
        if (activePower === 'SPY') return "Rearrange and remember opponent's cards";
        if (activePower === 'PEEK') return "Review your cards";
        if (activePower === 'KING') return "tap two cards to swap them";
        if (drawnCard) return "Swap or discard the card";
        return "Tap the deck to draw a card";
      }
    }
    return "";
  };
  const statusText = getStatusText();

  return (
    <ImageBackground source={require('../assets/Textures/Table_Background.png')} style={styles.container} resizeMode="cover">
      <StatusBar hidden={true} style="light" />
      
      <Animated.View style={[styles.achievementBox, notificationStyle]}>
        <View style={styles.achievementIcon}><Text style={{fontSize: 20}}>🏆</Text></View>
        <View>
          <Text style={styles.achievementTitle}>Unlocked!</Text>
          <Text style={styles.achievementName}>{activeNotification}</Text>
        </View>
      </Animated.View>

      {gamePhase === 'START' && showUnlocks ? (
        <Animated.View style={[styles.menuContainer, animatedLightBgColor]}>
          <Animated.View style={[StyleSheet.absoluteFill, parallaxBackground]}>
            {BG_SUITS.map(suit => <FloatingSuit key={suit.id} {...suit} tiltX={tiltX} tiltY={tiltY} />)}
          </Animated.View>

          <TouchableOpacity style={styles.topBackBtn} onPress={() => handleBtnPress(() => setShowUnlocks(false))}>
            <Text style={styles.topBackTxt}>{"< BACK"}</Text>
          </TouchableOpacity>

          <Text style={styles.unlocksMainTitle}>DECK UNLOCKS</Text>

          <View style={styles.carouselWrapper} {...panResponder.panHandlers}>
            <TouchableOpacity style={styles.arrowLeft} onPress={handlePrevCarousel}><Text style={styles.arrowTxt}>{"<"}</Text></TouchableOpacity>
            <TouchableOpacity style={styles.arrowRight} onPress={handleNextCarousel}><Text style={styles.arrowTxt}>{">"}</Text></TouchableOpacity>

            {DECKS.map((deckItem, i) => (
              <CarouselCard 
                key={deckItem.id} 
                deckItem={deckItem} 
                index={i} 
                scrollIndex={scrollIndex} 
                tiltX={tiltX} 
                tiltY={tiltY} 
                isUnlocked={unlockedDecks.includes(deckItem.id)} 
              />
            ))}
          </View>

          <View style={styles.unlocksInfoBox}>
            <Text style={styles.deckNameTitle}>{DECKS[carouselIndex].name}</Text>
            
            <View style={[styles.reqBox, unlockedDecks.includes(DECKS[carouselIndex].id) && {borderColor: '#2ecc71', backgroundColor: 'rgba(46, 204, 113, 0.2)'}]}>
              <Text style={{fontSize: 16, marginRight: 8}}>{unlockedDecks.includes(DECKS[carouselIndex].id) ? "✅" : "🔒"}</Text>
              <Text style={styles.reqTxt}>Requirement: Win with score {DECKS[carouselIndex].req === Infinity ? "Any" : DECKS[carouselIndex].req} or below</Text>
            </View>

            {equippedDeck === DECKS[carouselIndex].id ? (
              <View style={[styles.actionBtnLarge, {backgroundColor: '#2ecc71', borderColor: '#27ae60'}]}><Text style={styles.actionBtnTxt}>EQUIPPED</Text></View>
            ) : unlockedDecks.includes(DECKS[carouselIndex].id) ? (
              <TouchableOpacity style={[styles.actionBtnLarge, {borderColor: '#f1c40f'}]} onPress={() => equipDeck(DECKS[carouselIndex].id)}><Text style={[styles.actionBtnTxt, {color: '#f1c40f'}]}>EQUIP DECK</Text></TouchableOpacity>
            ) : (
              <View style={[styles.actionBtnLarge, {backgroundColor: '#444', borderColor: '#222'}]}><Text style={[styles.actionBtnTxt, {color: '#888'}]}>LOCKED</Text></View>
            )}
          </View>

        </Animated.View>
      ) : gamePhase === 'START' ? (
        <Animated.View style={[styles.menuContainer, animatedBgColor]}>
          <Animated.View style={[StyleSheet.absoluteFill, parallaxBackground]}>
            {BG_SUITS.map(suit => <FloatingSuit key={suit.id} {...suit} tiltX={tiltX} tiltY={tiltY} />)}
          </Animated.View>

          <Animated.View style={parallaxForeground}>
            <View style={styles.logoCardSleeve}>
              <Image source={require('../assets/Textures/Main_logo.png')} style={styles.mainLogo} resizeMode="contain" />
              <Animated.View style={[styles.hologramGleam, hologramShine]} pointerEvents="none" />
            </View>

            <View style={styles.menuButtons}>
              <TouchableOpacity style={styles.glassBtn} onPress={() => handleBtnPress(startGame)}><Text style={styles.glassBtnText}>PLAY VS BOT</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.glassBtn, { borderColor: 'rgba(255, 255, 255, 0.3)' }]} onPress={() => handleBtnPress(() => setShowRules(true))}><Text style={[styles.glassBtnText, { color: '#fff' }]}>HOW TO PLAY</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.glassBtn, { borderColor: 'rgba(241, 196, 15, 0.9)' }]} onPress={() => handleBtnPress(() => setShowUnlocks(true))}><Text style={styles.glassBtnText}>UNLOCKS</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.glassBtn, { borderColor: 'rgba(255, 255, 255, 0.3)' }]} onPress={() => handleBtnPress(() => setShowStats(true))}><Text style={[styles.glassBtnText, { color: '#fff' }]}>STATS</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.glassBtn, { borderColor: 'rgba(255, 255, 255, 0.3)' }]} onPress={() => handleBtnPress(() => setShowSettings(true))}><Text style={[styles.glassBtnText, { color: '#fff' }]}>SETTINGS</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.glassBtn, { borderColor: 'rgba(255, 255, 255, 0.3)' }]} onPress={() => handleBtnPress(() => setShowCredits(true))}><Text style={[styles.glassBtnText, { color: '#fff' }]}>CREDITS</Text></TouchableOpacity>
            </View>
          </Animated.View>

          {showRules && (
            <View style={styles.rulesOverlay}>
              <View style={[styles.rulesCard, { width: width * 0.9, height: 570, paddingBottom: 15 }]}>
                
                <Text style={styles.rulesHeader}>HOW TO PLAY</Text>
                
                <View style={{ flex: 1, marginBottom: 10 }}>
                  <Text style={styles.rulesSub}>🎯 THE GOAL</Text>
                  <Text style={styles.rulesText}>Have the lowest value cards by the end of the game.</Text>
                  
                  <Text style={styles.rulesSub}>🎯 STRATEGY</Text>
                  <Text style={styles.rulesText}>
                    • Memorize cards in your hand at the beginning.{"\n"}
                    • Draw a card from the deck.{"\n"}
                    • Play / Discard it or swap it with a higher value card from your hand.{"\n"}
                    • Use power cards to your advantage.
                  </Text>
                  
                  <Text style={styles.rulesSub}>🃏 CARD VALUES</Text>
                  <Text style={styles.rulesText}>• Ace = 1 point | Numbers = Face Value (2 - 10){"\n"}• Jack = 11, Queen = 12, King = 13</Text>
                  
                  <Text style={styles.rulesSub}>⚡ POWER CARDS</Text>
                  <Text style={styles.rulesText}>
                    <Text style={{fontWeight: 'bold', color: '#f1c40f'}}>7 CARD:</Text> Peek at opponent's cards and rearrange.{"\n"}
                    <Text style={{fontWeight: 'bold', color: '#f1c40f'}}>10 CARD:</Text> Peek at your own cards.{"\n"}
                    <Text style={{fontWeight: 'bold', color: '#f1c40f'}}>KING CARD:</Text> Swap cards with bot.
                  </Text>
                </View>

                <TouchableOpacity 
                  style={[styles.closeBtn, { marginTop: 'auto' }]} 
                  onPress={() => handleBtnPress(() => setShowRules(false))}
                >
                  <Text style={styles.closeBtnText}>READY</Text>
                </TouchableOpacity>
                
              </View>
            </View>
          )}

          {showSettings && (
            <View style={styles.rulesOverlay}>
              <View style={styles.rulesCard}>
                <Text style={styles.rulesHeader}>SETTINGS</Text>
                <ScrollView style={{ flexShrink: 1, marginBottom: 15 }} showsVerticalScrollIndicator={false}>
                  <View style={styles.settingRow}><Text style={styles.rulesSub}>Visual Guide</Text><Switch trackColor={{ false: "#767577", true: "#f1c40f" }} thumbColor={visualGuide ? "#fff" : "#f4f3f4"} onValueChange={() => { handleBtnPress(); setVisualGuide(!visualGuide); }} value={visualGuide} /></View>
                  <View style={styles.settingRow}><Text style={styles.rulesSub}>Vibrations</Text><Switch trackColor={{ false: "#767577", true: "#f1c40f" }} thumbColor={vibrationEnabled ? "#fff" : "#f4f3f4"} onValueChange={() => { const nextState = !vibrationEnabled; vibEnabledRef.current = nextState; setVibrationEnabled(nextState); handleBtnPress(); }} value={vibrationEnabled} /></View>
                  <Text style={[styles.rulesText, {marginBottom: 20}]}>Haptic feedback when interacting with cards and powers.</Text>
                </ScrollView>
                <TouchableOpacity style={styles.closeBtn} onPress={() => handleBtnPress(() => setShowSettings(false))}><Text style={styles.closeBtnText}>CLOSE</Text></TouchableOpacity>
              </View>
            </View>
          )}

          {showStats && (
            <View style={styles.rulesOverlay}>
              <View style={styles.rulesCard}>
                <Text style={styles.rulesHeader}>LIFETIME STATS</Text>
                <View style={styles.statContainer}>
                  <View style={styles.statRow}><Text style={styles.statLabel}>LIFETIME WINS</Text><Text style={[styles.statValue, {color: '#2ecc71'}]}>{stats.wins}</Text></View>
                  <View style={styles.statRow}><Text style={styles.statLabel}>LIFETIME LOSSES</Text><Text style={[styles.statValue, {color: '#e74c3c'}]}>{stats.losses}</Text></View>
                  <View style={styles.statRow}><Text style={styles.statLabel}>BEST SCORE</Text><Text style={[styles.statValue, {color: '#f1c40f'}]}>{stats.bestScore !== null ? stats.bestScore : '-'}</Text></View>
                  <View style={styles.statRow}><Text style={styles.statLabel}>WORST SCORE</Text><Text style={[styles.statValue, {color: '#999'}]}>{stats.worstScore !== null ? stats.worstScore : '-'}</Text></View>
                </View>
                <TouchableOpacity style={styles.closeBtn} onPress={() => handleBtnPress(() => setShowStats(false))}><Text style={styles.closeBtnText}>CLOSE</Text></TouchableOpacity>
              </View>
            </View>
          )}

          {showCredits && (
            <View style={styles.rulesOverlay}>
              <View style={styles.rulesCard}>
                <Text style={styles.rulesHeader}>CREDITS</Text>
                <Text style={[styles.rulesSub, {textAlign: 'center', marginBottom: 25, color: '#f1c40f'}]}>Designed, Coded and Developed by Abubaker Ali</Text>
                
                <View style={{ width: '100%', gap: 15 }}>
                  <TouchableOpacity style={[styles.actionBtnLarge, {backgroundColor: '#ff5b55', borderColor: '#c54843'}]} onPress={() => { handleBtnPress(); Linking.openURL('mailto:Abubazerboss@gmail.com'); }}>
                    <Text style={[styles.actionBtnTxt, {color: '#ffffff'}]}>Email</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={[styles.actionBtnLarge, {backgroundColor: '#0077b5', borderColor: '#005582'}]} onPress={() => { handleBtnPress(); Linking.openURL('https://www.linkedin.com/in/abubakaralii/'); }}>
                    <Text style={[styles.actionBtnTxt, {color: '#fff'}]}>LinkedIn</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={[styles.actionBtnLarge, {backgroundColor: '#24292e', borderColor: '#111'}]} onPress={() => { handleBtnPress(); Linking.openURL('https://github.com/Default-255'); }}>
                    <Text style={[styles.actionBtnTxt, {color: '#fff'}]}>GitHub</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity style={[styles.closeBtn, {marginTop: 30}]} onPress={() => handleBtnPress(() => setShowCredits(false))}>
                  <Text style={styles.closeBtnText}>CLOSE</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
          
        </Animated.View>
      ) : (
        <>
          <TouchableOpacity style={styles.topPauseBtn} onPress={() => handleBtnPress(() => setIsPaused(true))}><Text style={styles.topPauseTxt}>❚❚</Text></TouchableOpacity>
          
          {gamePhase === 'END' && (
            <View style={styles.overlay}>
               <View style={styles.resultCard}>
                  <Text style={styles.resultTitle}>GAME OVER</Text>
                  <View style={styles.scoreRow}>
                     <View style={styles.scoreBox}><Text style={styles.scoreLabel}>PLAYER</Text><Text style={styles.scoreNum}>{results.pScore}</Text></View>
                     <Text style={styles.vs}>VS</Text>
                     <View style={styles.scoreBox}><Text style={styles.scoreLabel}>BOT</Text><Text style={styles.scoreNum}>{results.bScore}</Text></View>
                  </View>
                  <Text style={styles.winnerTxt}>{results.winner === 'DRAW' ? "TIE!" : results.winner + " WINS!"}</Text>
                  <TouchableOpacity style={styles.restartBtn} onPress={() => handleBtnPress(startGame)}><Text style={styles.restartTxt}>REPLAY</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.menuReturnBtn} onPress={() => handleBtnPress(returnToMenu)}><Text style={styles.menuReturnTxt}>RETURN TO MENU</Text></TouchableOpacity>
               </View>
            </View>
          )}

          {isPaused && (
            <View style={styles.overlay}>
               <View style={[styles.resultCard, { borderColor: '#3498db' }]}>
                  <Text style={[styles.resultTitle, { color: '#3498db', marginBottom: 40 }]}>PAUSED</Text>
                  <TouchableOpacity style={[styles.restartBtn, { backgroundColor: '#3498db', marginBottom: 15, width: '100%', alignItems: 'center' }]} onPress={() => handleBtnPress(() => setIsPaused(false))}><Text style={styles.restartTxt}>RESUME</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.menuReturnBtn, { width: '100%', alignItems: 'center', marginBottom: 15 }]} onPress={() => handleBtnPress(() => setShowRules(true))}><Text style={styles.menuReturnTxt}>HOW TO PLAY</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.menuReturnBtn, { width: '100%', alignItems: 'center', marginBottom: 15 }]} onPress={() => handleBtnPress(() => setShowStats(true))}><Text style={styles.menuReturnTxt}>STATS</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.menuReturnBtn, { width: '100%', alignItems: 'center', marginBottom: 15 }]} onPress={() => handleBtnPress(() => setShowSettings(true))}><Text style={styles.menuReturnTxt}>SETTINGS</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.menuReturnBtn, { borderColor: '#e74c3c', width: '100%', alignItems: 'center' }]} onPress={() => handleBtnPress(returnToMenu)}><Text style={[styles.menuReturnTxt, { color: '#e74c3c' }]}>EXIT</Text></TouchableOpacity>
               </View>
            </View>
          )}

          {showStats && isPaused && (
            <View style={styles.rulesOverlay}>
              <View style={styles.rulesCard}>
                <Text style={styles.rulesHeader}>LIFETIME STATS</Text>
                <View style={styles.statContainer}>
                  <View style={styles.statRow}><Text style={styles.statLabel}>LIFETIME WINS</Text><Text style={[styles.statValue, {color: '#2ecc71'}]}>{stats.wins}</Text></View>
                  <View style={styles.statRow}><Text style={styles.statLabel}>LIFETIME LOSSES</Text><Text style={[styles.statValue, {color: '#e74c3c'}]}>{stats.losses}</Text></View>
                  <View style={styles.statRow}><Text style={styles.statLabel}>BEST SCORE</Text><Text style={[styles.statValue, {color: '#f1c40f'}]}>{stats.bestScore !== null ? stats.bestScore : '-'}</Text></View>
                  <View style={styles.statRow}><Text style={styles.statLabel}>WORST SCORE</Text><Text style={[styles.statValue, {color: '#999'}]}>{stats.worstScore !== null ? stats.worstScore : '-'}</Text></View>
                </View>
                <TouchableOpacity style={styles.closeBtn} onPress={() => handleBtnPress(() => setShowStats(false))}><Text style={styles.closeBtnText}>CLOSE</Text></TouchableOpacity>
              </View>
            </View>
          )}

          {showRules && isPaused && (
            <View style={styles.rulesOverlay}>
              <View style={[styles.rulesCard, { width: width * 0.9, height: 570, paddingBottom: 15 }]}>
                
                <Text style={styles.rulesHeader}>HOW TO PLAY</Text>
                
                <View style={{ flex: 1, marginBottom: 10 }}>
                  <Text style={styles.rulesSub}>🎯 THE GOAL</Text>
                  <Text style={styles.rulesText}>Have the lowest value cards by the end of the game.</Text>
                  
                  <Text style={styles.rulesSub}>🎯 STRATEGY</Text>
                  <Text style={styles.rulesText}>
                    • Memorize cards in your hand at the beginning.{"\n"}
                    • Draw a card from the deck.{"\n"}
                    • Play / Discard it or swap it with a higher value card from your hand.{"\n"}
                    • Use power cards to your advantage.
                  </Text>
                  
                  <Text style={styles.rulesSub}>🃏 CARD VALUES</Text>
                  <Text style={styles.rulesText}>• Ace = 1 point | Numbers = Face Value (2 - 10){"\n"}• Jack = 11, Queen = 12, King = 13</Text>
                  
                  <Text style={styles.rulesSub}>⚡ POWER CARDS</Text>
                  <Text style={styles.rulesText}>
                    <Text style={{fontWeight: 'bold', color: '#f1c40f'}}>7 CARD:</Text> Peek at opponent's cards and rearrange.{"\n"}
                    <Text style={{fontWeight: 'bold', color: '#f1c40f'}}>10 CARD:</Text> Peek at your own cards.{"\n"}
                    <Text style={{fontWeight: 'bold', color: '#f1c40f'}}>KING CARD:</Text> Swap cards with bot.
                  </Text>
                </View>

                <TouchableOpacity 
                  style={[styles.closeBtn, { marginTop: 'auto' }]} 
                  onPress={() => handleBtnPress(() => setShowRules(false))}
                >
                  <Text style={styles.closeBtnText}>CLOSE</Text>
                </TouchableOpacity>
                
              </View>
            </View>
          )}

          {showSettings && isPaused && (
            <View style={styles.rulesOverlay}>
              <View style={styles.rulesCard}>
                <Text style={styles.rulesHeader}>SETTINGS</Text>
                <ScrollView style={{ flexShrink: 1, marginBottom: 15 }} showsVerticalScrollIndicator={false}>
                  <View style={styles.settingRow}><Text style={styles.rulesSub}>Visual Guide</Text><Switch trackColor={{ false: "#767577", true: "#f1c40f" }} thumbColor={visualGuide ? "#fff" : "#f4f3f4"} onValueChange={() => { handleBtnPress(); setVisualGuide(!visualGuide); }} value={visualGuide} /></View>
                  <View style={styles.settingRow}><Text style={styles.rulesSub}>Vibrations</Text><Switch trackColor={{ false: "#767577", true: "#f1c40f" }} thumbColor={vibrationEnabled ? "#fff" : "#f4f3f4"} onValueChange={() => { const nextState = !vibrationEnabled; vibEnabledRef.current = nextState; setVibrationEnabled(nextState); handleBtnPress(); }} value={vibrationEnabled} /></View>
                  <Text style={[styles.rulesText, {marginBottom: 20}]}>Haptic feedback when interacting with cards and powers.</Text>
                </ScrollView>
                <TouchableOpacity style={styles.closeBtn} onPress={() => handleBtnPress(() => setShowSettings(false))}><Text style={styles.closeBtnText}>CLOSE</Text></TouchableOpacity>
              </View>
            </View>
          )}

          {gamePhase === 'DEALING' ? (
             <DealingSequence discardCard={discardPile[0]} onComplete={completeDealing} tiltX={tiltX} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultEquipped} />
          ) : (
            <>
              {showPlayerHandGuide && <Animated.View entering={FadeIn.duration(400)} exiting={FadeOut.duration(400)} style={[uiPos(5, 15, 290, CH + 35, 20), styles.tutHandBox]} pointerEvents="none">{gamePhase === 'MEMORIZE' && <View style={[styles.tutTextBg, { top: -35 }]}><Text style={styles.tutText}>Tap here to swap a card</Text></View>}</Animated.View>}
              {showBotHandGuide && <Animated.View entering={FadeIn.duration(400)} exiting={FadeOut.duration(400)} style={[uiPos(5, 4, 290, CH + 35, 20), styles.tutHandBox]} pointerEvents="none" />}
              {renderGhosts()}

              {(gamePhase === 'MEMORIZE' || currentTurn === 1) && <Animated.View entering={FadeIn.duration(400)} exiting={FadeOut.duration(300)} style={[uiPos(5, 1.5, 160, 35), styles.indicatorBox, currentTurn === 1 && styles.botActive]}><Text style={[styles.indicatorTxt, currentTurn === 1 && {color: '#ff4757'}]}>BOT TURN</Text></Animated.View>}

              {statusText !== "" && !isPaused && <Animated.View key={statusText} entering={FadeIn.duration(400)} exiting={FadeOut.duration(400)} style={uiPos(5, 6.5, width * 0.9, 40, 20)} pointerEvents="none"><Text style={styles.statusBarText}>{statusText}</Text></Animated.View>}

              <TouchableOpacity onPress={drawFromDeck} disabled={!!drawnCard || !!animationEvent || !!activePower || deck.length === 0 || gamePhase === 'REVEAL' || isPaused} style={pos(LAYOUT.DECK)}>
                  {deck?.length > 0 ? (<View style={styles.deckStack}><View pointerEvents="none"><Card card={{ isFaceUp: false }} backImage={activeDeckSrc} /></View><FaceDownFoil tiltX={tiltX} isDefaultDeck={isDefaultEquipped} /><View style={styles.deckCountBadge}><Text style={styles.deckCountText}>{deck.length}</Text></View></View>) : (<View style={styles.emptyDeck}></View>)}
                  {showDeckGuide && <Animated.View entering={FadeIn.duration(400)} exiting={FadeOut.duration(400)} style={styles.tutBox} pointerEvents="none" />}
              </TouchableOpacity>

              {timer > 0 && <View style={[pos(LAYOUT.CENTER, 50), styles.timerBox]} pointerEvents="none"><Text style={styles.timerText}>{timer}</Text></View>}

              <View style={[pos(LAYOUT.CENTER), animationEvent ? { opacity: 0 } : { opacity: 1 }]}>{drawnCard ? (<FlippableCard card={drawnCard} tiltX={tiltX} onPress={() => {}} gamePhase={gamePhase} isPlayer={false} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultEquipped} />) : (<View style={styles.slot}></View>)}</View>

              <TouchableOpacity onPress={discardDrawnCard} style={pos(LAYOUT.DISCARD)} disabled={gamePhase === 'REVEAL' || isPaused}>
                  {discardPile?.length > 1 && (<View pointerEvents="none" style={{position: 'absolute', width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center'}}><Card card={discardPile[1]} backImage={activeDeckSrc} /></View>)}
                  {discardPile?.length === 1 && (<View style={styles.pile} pointerEvents="none"><Text style={styles.pileT}>DISCARD</Text></View>)}
                  {discardPile?.length > 0 ? (
                    <Animated.View pointerEvents="none" style={activeDiscardStyle}>
                      <Animated.View style={discardFoilOuterStyle}><Animated.View style={discardFoilStyle} /></Animated.View>
                      <Card card={discardPile[0]} backImage={activeDeckSrc} />
                    </Animated.View>
                  ) : (<View style={styles.pile}><Text style={styles.pileT}>DISCARD</Text></View>)}
                  {showDiscardGuide && <Animated.View entering={FadeIn.duration(400)} exiting={FadeOut.duration(400)} style={styles.tutBox} pointerEvents="none" />}
              </TouchableOpacity>

              {(activePower || gamePhase === 'MEMORIZE') && !isPaused && (<View style={uiPos(5, 12, 150, 50, 20)}>{(activePower === 'PEEK' || activePower === 'SPY') && (<TouchableOpacity style={styles.actionBtn} onPress={() => handleBtnPress(finalizePower)}><Text style={styles.actionTxt}>FINISH POWER</Text></TouchableOpacity>)}{gamePhase === 'MEMORIZE' && (<TouchableOpacity style={styles.actionBtn} onPress={() => handleBtnPress(endMemorizePhase)}><Text style={styles.actionTxt}>READY</Text></TouchableOpacity>)}</View>)}

              {(gamePhase === 'MEMORIZE' || currentTurn === 0) && <Animated.View entering={FadeIn.duration(400)} exiting={FadeOut.duration(300)} style={[uiPos(5, 17.5, 220, 35), styles.indicatorBox, currentTurn === 0 && styles.playerActive]}><Text style={[styles.indicatorTxt, currentTurn === 0 && {color: '#2ed573'}]}>YOUR TURN {currentTurn === 0 && gamePhase === 'PLAY' && !activePower ? `(${turnTimer}s)` : ''}</Text></Animated.View>}
              
              {players[1]?.hand.map((c, i) => {
                const isAnimating = !!animationEvent && ((animationEvent.type === 'BOT_SWAP' && Number(animationEvent.handIdx) === i) || (animationEvent.type === 'REARRANGE' && ((Number(animationEvent.from?.pIdx) === 1 && Number(animationEvent.from?.cIdx) === i) || (Number(animationEvent.to?.pIdx) === 1 && Number(animationEvent.to?.cIdx) === i))) || (animationEvent.type === 'KING_SWAP' && ((Number(animationEvent.from?.pIdx) === 1 && Number(animationEvent.from?.cIdx) === i) || (Number(animationEvent.to?.pIdx) === 1 && Number(animationEvent.to?.cIdx) === i))));
                return (
                  <View key={`bot-${i}`} pointerEvents={isAnimating ? "none" : "auto"} style={[pos(LAYOUT.BOT[i]), { opacity: isAnimating ? 0 : 1 }]}>
                    <FlippableCard card={c} tiltX={tiltX} onPress={()=>onCardClick(1,i)} gamePhase={gamePhase} isPlayer={false} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultEquipped} />
                    {selections.some(s => s.pIdx === 1 && s.cIdx === i) && <View style={styles.highlightOverlay} pointerEvents="none" />}
                  </View>
                );
              })}

              {players[0]?.hand.map((c, i) => {
                const isAnimating = !!animationEvent && ((animationEvent.type === 'SWAP_REPLACE' && Number(animationEvent.handIdx) === i) || (animationEvent.type === 'REARRANGE' && ((Number(animationEvent.from?.pIdx) === 0 && Number(animationEvent.from?.cIdx) === i) || (Number(animationEvent.to?.pIdx) === 0 && Number(animationEvent.to?.cIdx) === i))) || (animationEvent.type === 'KING_SWAP' && ((Number(animationEvent.from?.pIdx) === 0 && Number(animationEvent.from?.cIdx) === i) || (Number(animationEvent.to?.pIdx) === 0 && Number(animationEvent.to?.cIdx) === i))));
                return (
                  <View key={`player-${i}`} pointerEvents={isAnimating ? "none" : "auto"} style={[pos(LAYOUT.PLAYER[i]), { opacity: isAnimating ? 0 : 1 }]}>
                    <FlippableCard card={c} tiltX={tiltX} onPress={()=>onCardClick(0,i)} gamePhase={gamePhase} isPlayer={true} activeDeckSrc={activeDeckSrc} isDefaultDeck={isDefaultEquipped} />
                    {selections.some(s => s.pIdx === 0 && s.cIdx === i) && <View style={styles.highlightOverlay} pointerEvents="none" />}
                  </View>
                );
              })}
            </>
          )}
        </>
      )}
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0a' },
  menuContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  logoCardSleeve: { padding: 10, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.15)', overflow: 'hidden', backgroundColor: 'rgba(255, 255, 255, 0.03)', marginBottom: 60 },
  mainLogo: { width: width * 0.75, height: 160 }, 
  hologramGleam: { position: 'absolute', top: -50, bottom: -50, width: 80, backgroundColor: 'rgba(255, 255, 255, 0.3)', shadowColor: '#fff', shadowOpacity: 1, shadowRadius: 20, elevation: 10 },
  menuButtons: { width: '100%', alignItems: 'center', gap: 12, zIndex: 10 }, 
  glassBtn: { backgroundColor: 'rgba(255, 255, 255, 0.08)', paddingVertical: 18, paddingHorizontal: 40, borderRadius: 18, width: '80%', alignItems: 'center', borderWidth: 1.5, borderColor: 'rgba(241, 196, 15, 0.6)' },
  glassBtnText: { color: '#f1c40f', fontSize: 18, fontWeight: '900', letterSpacing: 2, textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: {width: 1, height: 1}, textShadowRadius: 3 },
  rulesOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center', alignItems: 'center', zIndex: 10005 },
  rulesCard: { width: '85%', maxHeight: '85%', backgroundColor: '#111', borderRadius: 20, padding: 25, borderWidth: 2, borderColor: '#f1c40f' },
  rulesHeader: { color: '#f1c40f', fontSize: 24, fontWeight: '900', textAlign: 'center', marginBottom: 20, letterSpacing: 1 },
  rulesSub: { color: '#fff', fontSize: 16, fontWeight: 'bold', marginTop: 15, marginBottom: 5 },
  rulesText: { color: '#bbb', fontSize: 14, lineHeight: 22 },
  closeBtn: { backgroundColor: '#f1c40f', padding: 15, borderRadius: 15, alignItems: 'center', marginTop: 10 },
  closeBtnText: { color: '#000', fontWeight: '900', fontSize: 14 },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 15 },
  topPauseBtn: { position: 'absolute', top: 50, right: 20, zIndex: 100, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 15, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#444' },
  topPauseTxt: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  indicatorBox: { backgroundColor: '#111', borderRadius: 20, borderWidth: 2, borderColor: '#333' },
  botActive: { borderColor: '#ff4757', shadowColor: '#ff4757', shadowOpacity: 0.8, shadowRadius: 10, elevation: 10 },
  playerActive: { borderColor: '#2ed573', shadowColor: '#2ed573', shadowOpacity: 0.8, shadowRadius: 10, elevation: 10 },
  indicatorTxt: { fontWeight: '900', color: '#555', letterSpacing: 1, fontSize: 12 },
  actionBtn: { backgroundColor: '#f1c40f', paddingVertical: 12, paddingHorizontal: 25, borderRadius: 25, shadowColor: '#f1c40f', shadowOpacity: 0.5, shadowRadius: 8, elevation: 5 },
  actionTxt: { color: '#000', fontWeight: '900', fontSize: 14 },
  statusBarText: { color: '#f1c40f', fontSize: 16, fontWeight: 'bold', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 3, letterSpacing: 0.5 },
  tutBox: { position: 'absolute', top: -12, bottom: -12, left: -12, right: -12, borderWidth: 2, borderColor: '#f1c40f', borderStyle: 'dashed', borderRadius: 14, zIndex: 50 },
  tutHandBox: { borderWidth: 2, borderColor: '#f1c40f', borderStyle: 'dashed', borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
  tutTextBg: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.85)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, width: 140, alignSelf: 'center', zIndex: 60 },
  tutText: { color: '#f1c40f', fontSize: 10, fontWeight: 'bold', textAlign: 'center', lineHeight: 14 },
  deckStack: { width: '100%', height: '100%', position: 'absolute', justifyContent: 'center', alignItems: 'center' },
  deckCountBadge: { position: 'absolute', bottom: 5, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.8)', paddingHorizontal: 6, borderRadius: 8, borderWidth: 1, borderColor: '#444' },
  deckCountText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
  emptyDeck: { width: '100%', height: '100%', position: 'absolute', backgroundColor: 'rgba(26,26,26,0.6)', borderRadius: 10, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#e74c3c', borderStyle: 'dashed' },
  pile: { width: '100%', height: '100%', position: 'absolute', backgroundColor: 'rgba(26,26,26,0.6)', borderRadius: 10, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#333' },
  pileT: { color: '#555', fontSize: 10, fontWeight: 'bold' },
  slot: { width: '100%', height: '100%', position: 'absolute', borderStyle: 'dashed', borderWidth: 2, borderColor: '#fff', borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  highlightOverlay: { position: 'absolute', top: -4, left: -2, right: -2, bottom: -4, borderWidth: 3.5, borderColor: '#f1c40f', borderRadius: 12, pointerEvents: 'none', zIndex: 10 },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center', zIndex: 10000 },
  resultCard: { width: '85%', backgroundColor: '#1a1a1a', borderRadius: 20, padding: 30, alignItems: 'center', borderWidth: 2, borderColor: '#f1c40f' },
  resultTitle: { color: '#f1c40f', fontSize: 32, fontWeight: '900', marginBottom: 20 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 30 },
  scoreBox: { alignItems: 'center', padding: 10 },
  scoreLabel: { color: '#aaa', fontSize: 10, fontWeight: 'bold' },
  scoreNum: { color: '#fff', fontSize: 40, fontWeight: '900' },
  vs: { color: '#f1c40f', fontSize: 18, fontWeight: 'bold', marginHorizontal: 20 },
  winnerTxt: { color: '#27ae60', fontSize: 24, fontWeight: 'bold', marginBottom: 30 },
  restartBtn: { backgroundColor: '#f1c40f', paddingVertical: 15, paddingHorizontal: 40, borderRadius: 30 },
  restartTxt: { color: '#000', fontWeight: '900', fontSize: 14 },
  menuReturnBtn: { marginTop: 15, paddingVertical: 12, paddingHorizontal: 30, borderRadius: 25, borderWidth: 2, borderColor: '#555', backgroundColor: '#111' },
  menuReturnTxt: { color: '#aaa', fontWeight: 'bold', fontSize: 12, letterSpacing: 1 },
  timerBox: { width: 100, height: 100, justifyContent: 'center', alignItems: 'center', transform: [{translateX: -50}, {translateY: -50}] },
  timerText: { fontSize: 60, fontWeight: '900', color: 'rgba(241, 196, 15, 0.4)' },
  foilClipper: { ...StyleSheet.absoluteFillObject, overflow: 'hidden', borderRadius: 10 },
  genericFoilGleam: { position: 'absolute', top: -100, bottom: -100, width: 40 },
  
  topBackBtn: { position: 'absolute', top: 50, left: 20, padding: 10, zIndex: 100 },
  topBackTxt: { color: '#f1c40f', fontSize: 16, fontWeight: '900', letterSpacing: 1 },
  unlocksMainTitle: { position: 'absolute', top: 100, color: '#fff', fontSize: 32, fontWeight: '900', letterSpacing: 2, textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: {width: 1, height: 1}, textShadowRadius: 5 },
  
  carouselWrapper: { width: width, height: 400, justifyContent: 'center', alignItems: 'center', marginTop: 40 },
  
  arrowLeft: { position: 'absolute', left: 10, padding: 20, zIndex: 100 },
  arrowRight: { position: 'absolute', right: 10, padding: 20, zIndex: 100 },
  arrowTxt: { color: 'rgba(241, 196, 15, 0.6)', fontSize: 40, fontWeight: 'bold' },

  carouselCard: { width: 180, height: 260, borderRadius: 20, borderWidth: 4.5, borderColor: '#f1c40f', overflow: 'hidden', backgroundColor: '#222', shadowColor: '#000', shadowOffset: { width: 0, height: 30 }, shadowOpacity: 1, shadowRadius: 25, elevation: 40 },
  carouselImg: { width: '100%', height: '100%', resizeMode: 'cover' },
  
  miniLockOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center' },
  
  unlocksInfoBox: { position: 'absolute', bottom: 50, width: '80%', alignItems: 'center' },
  deckNameTitle: { color: '#f1c40f', fontSize: 26, fontWeight: '900', marginBottom: 15, textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: {width: 1, height: 1}, textShadowRadius: 3 },
  reqBox: { flexDirection: 'row', alignItems: 'center', marginBottom: 20, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 25, borderWidth: 1, borderColor: '#e74c3c' },
  reqTxt: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  
  actionBtnLarge: { paddingVertical: 18, width: '100%', borderRadius: 20, alignItems: 'center', borderWidth: 2 },
  actionBtnTxt: { fontSize: 16, fontWeight: '900', letterSpacing: 1 },

  achievementBox: { position: 'absolute', top: 0, left: 20, right: 20, backgroundColor: '#111', borderWidth: 2, borderColor: '#f1c40f', borderRadius: 15, padding: 15, flexDirection: 'row', alignItems: 'center', zIndex: 10001, shadowColor: '#f1c40f', shadowOpacity: 0.5, shadowRadius: 10, elevation: 10 },
  achievementIcon: { marginRight: 15 },
  achievementTitle: { color: '#aaa', fontSize: 12, fontWeight: 'bold' },
  achievementName: { color: '#f1c40f', fontSize: 16, fontWeight: '900' },

  statContainer: { width: '100%', marginBottom: 20 },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', padding: 15, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  statLabel: { color: '#aaa', fontSize: 14, fontWeight: 'bold', letterSpacing: 1 },
  statValue: { color: '#fff', fontSize: 20, fontWeight: '900' }
});