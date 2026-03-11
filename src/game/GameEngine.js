import { useState, useEffect, useCallback } from 'react';
import { Vibration } from 'react-native'; 
import { createDeck, shuffleDeck } from '../constants/CardData';

// ✨ FIX: Now accepts vibrationEnabled from HomeScreen
export const useGameLogic = (vibrationEnabled = true) => {
  const [deck, setDeck] = useState([]);
  const [discardPile, setDiscardPile] = useState([]);
  const [players, setPlayers] = useState([]);
  const [drawnCard, setDrawnCard] = useState(null);
  const [gamePhase, setGamePhase] = useState('START'); 
  const [currentTurn, setCurrentTurn] = useState(0); 
  const [activePower, setActivePower] = useState(null);
  const [selections, setSelections] = useState([]);
  const [animationEvent, setAnimationEvent] = useState(null);
  const [timer, setTimer] = useState(0); 
  const [turnTimer, setTurnTimer] = useState(15); 
  const [isPaused, setIsPaused] = useState(false); 

  const [botMemory, setBotMemory] = useState({ ownHand: [null, null, null], playerHand: [null, null, null] });

  const getCardValue = (card) => {
    if (!card) return 0;
    const values = { 'A': 1, 'J': 11, 'Q': 12, 'K': 13 };
    return values[card.rank] || parseInt(card.rank);
  };

  const updateMemory = (pIdx, cIdx, card, isKnown = true) => {
    setBotMemory(prev => ({
      ...prev,
      ownHand: pIdx === 1 
        ? prev.ownHand.map((c, i) => i === cIdx ? (isKnown ? card : null) : c)
        : prev.ownHand,
      playerHand: pIdx === 0
        ? prev.playerHand.map((c, i) => i === cIdx ? (isKnown ? card : null) : c)
        : prev.playerHand
    }));
  };

  const triggerEndSequence = () => {
    if (gamePhase === 'REVEAL' || gamePhase === 'END') return;
    setGamePhase('REVEAL');
    setPlayers(prev => prev.map(p => ({
        ...p,
        hand: p.hand.map(c => ({ ...c, isFaceUp: true }))
    })));
    setTimeout(() => { setGamePhase('END'); }, 3000);
  };

  useEffect(() => {
    let interval = null;
    if (activePower && timer > 0 && currentTurn === 0 && !animationEvent && !isPaused) {
      interval = setInterval(() => { setTimer((prev) => prev - 1); }, 1000);
    } else if (activePower && timer === 0 && currentTurn === 0 && !animationEvent && !isPaused) {
      finalizePower(); 
    }
    return () => clearInterval(interval);
  }, [activePower, timer, currentTurn, animationEvent, isPaused]);

  // ✨ VIBRATION LOGIC WRAPPED WITH TOGGLE ✨
  useEffect(() => {
    if (currentTurn === 0) {
      setTurnTimer(15);
      if (gamePhase === 'PLAY') {
        // Now respects the master toggle switch!
        if (vibrationEnabled) {
          Vibration.vibrate(100); 
        }
      }
    }
  }, [currentTurn, gamePhase, vibrationEnabled]);

  const handleTurnTimeout = useCallback(() => {
    if (drawnCard) {
        setAnimationEvent({
          type: 'DISCARD_FROM_CENTER', card: { ...drawnCard, isFaceUp: true },
          onFinish: () => {
            setDiscardPile(p => [{ ...drawnCard, isFaceUp: true }, ...p]);
            setDrawnCard(null); setAnimationEvent(null);
            setCurrentTurn(1); 
          }
        });
    } else {
        setCurrentTurn(1); 
    }
  }, [drawnCard]);

  useEffect(() => {
    let interval = null;
    if (gamePhase === 'PLAY' && currentTurn === 0 && !activePower && !animationEvent && !isPaused) {
      interval = setInterval(() => {
        setTurnTimer(prev => {
          if (prev <= 1) {
            handleTurnTimeout();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [gamePhase, currentTurn, activePower, animationEvent, handleTurnTimeout, isPaused]);

  useEffect(() => {
    if (gamePhase === 'PLAY' && currentTurn === 1 && !activePower && !animationEvent && !drawnCard && !isPaused) {
      if (deck.length === 0) { triggerEndSequence(); return; }

      const timerId = setTimeout(() => {
        const nD = [...deck];
        const drawn = nD.pop();
        const drawnVal = getCardValue(drawn);
        const isPower = ['7', '10', 'K'].includes(drawn.rank);

        setAnimationEvent({
          type: 'DRAW', 
          card: { ...drawn, isFaceUp: false }, 
          onFinish: () => {
            setDeck(nD); 
            setDrawnCard({ ...drawn, isFaceUp: false });
            setAnimationEvent(null); 

            setTimeout(() => {
              const BLIND_VAL = 6; 
              let worstVal = -99; let worstIdx = 0;

              botMemory.ownHand.forEach((c, i) => {
                const v = c ? getCardValue(c) : BLIND_VAL; 
                if (v > worstVal) { worstVal = v; worstIdx = i; }
              });

              if (isPower) { executeBotAction('PLAY', drawn); } 
              else if (drawnVal < worstVal) { executeBotAction('SWAP', drawn, worstIdx); } 
              else { executeBotAction('PLAY', drawn); }
            }, 800);
          }
        });
      }, 1000);
      return () => clearTimeout(timerId);
    }
  }, [currentTurn, gamePhase, activePower, animationEvent, drawnCard, deck.length, botMemory, isPaused]); 

  const executeBotAction = (action, card, idx) => {
    if (action === 'SWAP') {
      const old = players[1].hand[idx];
      setAnimationEvent({
        type: 'BOT_SWAP', 
        inbound: { ...card, isFaceUp: false }, 
        outbound: { ...old, isFaceUp: true }, 
        handIdx: idx,
        onFinish: () => {
          setPlayers(p => {
            const n = [...p]; n[1].hand[idx] = { ...card, isFaceUp: false };
            return n;
          });
          updateMemory(1, idx, card); 
          setDiscardPile(p => [{ ...old, isFaceUp: true }, ...p]);
          setDrawnCard(null); 
          setAnimationEvent(null);
          handlePowerLogic(old, true); 
        }
      });
    } else {
      setAnimationEvent({
        type: 'DISCARD_FROM_CENTER', card: { ...card, isFaceUp: true },
        onFinish: () => {
          setDiscardPile(p => [{ ...card, isFaceUp: true }, ...p]);
          setDrawnCard(null); 
          setAnimationEvent(null);
          handlePowerLogic(card, true);
        }
      });
    }
  };

  const handlePowerLogic = (card, isBot) => {
    if (deck.length === 0) { triggerEndSequence(); return; }

    if (card.rank === '10') {
      if (isBot) {
        setActivePower('BOT_DELAY');
        players[1].hand.forEach((c, i) => updateMemory(1, i, c));
        setTimeout(() => { setActivePower(null); setCurrentTurn(0); }, 1500); 
      } else {
        setActivePower('PEEK');
        setTimer(3);
        setPlayers(p => p.map(u => u.id === 0 ? {...u, hand: u.hand.map(c => ({...c, isFaceUp: true}))} : u));
      }
    } 
    else if (card.rank === '7') {
      if (isBot) {
        players[0].hand.forEach((c, i) => updateMemory(0, i, c));
        executeBotRearrangeSequence(3); 
      } else {
        setActivePower('SPY');
        setTimer(10);
        setPlayers(p => p.map(u => u.id === 1 ? {...u, hand: u.hand.map(c => ({...c, isFaceUp: true}))} : u));
      }
    } 
    else if (card.rank === 'K') {
      if (isBot) { 
        let bWorstVal = -1, bWorstIdx = 0;
        botMemory.ownHand.forEach((c, i) => {
            const v = c ? getCardValue(c) : 6; 
            if (v > bWorstVal) { bWorstVal = v; bWorstIdx = i; }
        });

        let targetIdx = -1;
        const knownPlayerCards = botMemory.playerHand.map((c, i) => ({ c, i })).filter(x => x.c !== null);

        if (knownPlayerCards.length > 0) {
            let bestVal = 99;
            knownPlayerCards.forEach(item => {
                const val = getCardValue(item.c);
                if (val < bestVal) { bestVal = val; targetIdx = item.i; }
            });
        } else {
            targetIdx = Math.floor(Math.random() * 3);
        }

        botKingSwap(bWorstIdx, targetIdx); 
      } else { 
        setActivePower('KING'); 
        setTimer(10);
      }
    } 
    else {
      setCurrentTurn(isBot ? 0 : 1);
    }
  };

  const executeBotRearrangeSequence = (swapsRemaining) => {
    if (swapsRemaining <= 0) {
        setAnimationEvent(null);
        setCurrentTurn(0);
        return;
    }

    let i1 = Math.floor(Math.random() * 3);
    let i2 = Math.floor(Math.random() * 3);
    while (i1 === i2) { i2 = Math.floor(Math.random() * 3); }
    
    setPlayers(currentPlayers => {
        const pHand = currentPlayers[0].hand;
        const cA = pHand[i1];
        const cB = pHand[i2];

        setAnimationEvent({
            type: 'REARRANGE', from: {pIdx:0, cIdx:i1}, to: {pIdx:0, cIdx:i2}, cardA: cA, cardB: cB,
            onFinish: () => {
                setPlayers(finalPlayers => {
                    const n = [...finalPlayers];
                    const hand = [...n[0].hand];
                    const temp = hand[i1];
                    hand[i1] = hand[i2];
                    hand[i2] = temp;
                    n[0].hand = hand;
                    return n;
                });

                setBotMemory(prev => {
                    const pH = [...prev.playerHand];
                    const tempM = pH[i1];
                    pH[i1] = pH[i2];
                    pH[i2] = tempM;
                    return { ...prev, playerHand: pH };
                });

                setTimeout(() => { executeBotRearrangeSequence(swapsRemaining - 1); }, 50); 
            }
        });
        return currentPlayers; 
    });
  };

  const botKingSwap = (myIdx, pIdx) => {
    setPlayers(currentPlayers => {
        const bC = currentPlayers[1].hand[myIdx];
        const pC = currentPlayers[0].hand[pIdx];

        setAnimationEvent({
            type: 'KING_SWAP', from: {pIdx: 1, cIdx: myIdx}, to: {pIdx: 0, cIdx: pIdx}, cardA: bC, cardB: pC,
            onFinish: () => {
                setPlayers(p => {
                    const n = [...p]; 
                    n[1].hand[myIdx] = pC; 
                    n[0].hand[pIdx] = bC;
                    return n;
                });
                updateMemory(1, myIdx, pC, true);
                updateMemory(0, pIdx, bC, true);
                setAnimationEvent(null); 
                setCurrentTurn(0);
            }
        });
        return currentPlayers;
    });
  };

  const startGame = () => {
    const d = shuffleDeck(createDeck());
    
    const pH = d.splice(0, 3).map(c => ({...c, isFaceUp: false}));
    const bH = d.splice(0, 3).map(c => ({...c, isFaceUp: false}));
    
    setPlayers([{ id: 0, hand: pH }, { id: 1, hand: bH }]);
    setDeck(d); 
    setDiscardPile([{...d.pop(), isFaceUp: true}]);
    setBotMemory({ ownHand: [null, null, null], playerHand: [null, null, null] });
    setTurnTimer(15);
    setIsPaused(false);
    
    setGamePhase('DEALING');
  };

  const completeDealing = () => {
    setPlayers(p => p.map(u => u.id === 0 ? {...u, hand: u.hand.map(c => ({...c, isFaceUp: true}))} : u));
    setGamePhase('MEMORIZE');
  };

  const endMemorizePhase = () => {
    setBotMemory(prev => ({ ownHand: players[1].hand.map(c => c), playerHand: [null, null, null] }));
    setPlayers(p => p.map(u => ({...u, hand: u.hand.map(c => ({...c, isFaceUp: false}))})));
    setGamePhase('PLAY');
  };

  const drawFromDeck = () => {
    if (isPaused || gamePhase === 'PLAY' && deck.length === 0) { triggerEndSequence(); return; }
    if (gamePhase !== 'PLAY' || currentTurn !== 0 || drawnCard || animationEvent) return;
    const nD = [...deck]; const c = nD.pop();
    setAnimationEvent({
      type: 'DRAW', card: { ...c, isFaceUp: true },
      onFinish: () => { setDeck(nD); setDrawnCard({ ...c, isFaceUp: true }); setAnimationEvent(null); }
    });
  };

  const discardDrawnCard = () => {
    if (isPaused || !drawnCard || animationEvent) return;
    const temp = {...drawnCard};
    setAnimationEvent({
      type: 'DISCARD_FROM_CENTER', card: { ...temp, isFaceUp: true },
      onFinish: () => {
        setDiscardPile(p => [{...temp, isFaceUp: true}, ...p]);
        setDrawnCard(null); setAnimationEvent(null);
        handlePowerLogic(temp, false); 
      }
    });
  };

  const swapDrawnCard = (pIdx, cIdx) => {
    if (isPaused || animationEvent) return;
    if ((gamePhase === 'MEMORIZE' && pIdx === 0) || (activePower === 'SPY' && pIdx === 1) || activePower === 'KING') {
        if (selections.length === 0) { setSelections([{pIdx, cIdx}]); return; }
        const f = selections[0];
        
        if (f.pIdx === pIdx && f.cIdx === cIdx) { setSelections([]); return; }

        if (activePower === 'KING' && f.pIdx === pIdx) {
            setSelections([{pIdx, cIdx}]); 
            return; 
        }

        const cA = players[f.pIdx].hand[f.cIdx]; const cB = players[pIdx].hand[cIdx];
        setAnimationEvent({
            type: f.pIdx === pIdx ? 'REARRANGE' : 'KING_SWAP', from: f, to: { pIdx, cIdx }, cardA: cA, cardB: cB,
            onFinish: () => {
                setPlayers(curr => {
                    const n = [...curr];
                    let finalCA = cA; let finalCB = cB;
                    if (f.pIdx === 1 && pIdx === 1) { 
                       const isBoardFaceDown = n[1].hand.every(c => c.isFaceUp === false);
                       if (isBoardFaceDown) { finalCA = { ...cA, isFaceUp: false }; finalCB = { ...cB, isFaceUp: false }; }
                    }
                    n[f.pIdx].hand[f.cIdx] = finalCB; n[pIdx].hand[cIdx] = finalCA;
                    return n;
                });
                setSelections([]); setAnimationEvent(null);
                if (activePower === 'KING') finalizePower();
            }
        });
        return;
    }
    if (!drawnCard || pIdx !== 0) return;
    
    const old = players[0].hand[cIdx];
    setAnimationEvent({
        type: 'SWAP_REPLACE', inbound: { ...drawnCard, isFaceUp: false }, outbound: { ...old, isFaceUp: true }, handIdx: cIdx,
        onFinish: () => {
            setPlayers(curr => {
                const n = [...curr]; n[0].hand[cIdx] = { ...drawnCard, isFaceUp: false };
                return n;
            });
            updateMemory(0, cIdx, null, false);
            setDiscardPile(prev => [{...old, isFaceUp: true}, ...prev]);
            setDrawnCard(null); setAnimationEvent(null);
            handlePowerLogic(old, false);
        }
    });
  };

  const finalizePower = () => {
    setPlayers(p => p.map(u => ({...u, hand: u.hand.map(c => ({...c, isFaceUp: false}))})));
    setActivePower(null); setSelections([]); 
    setTimer(0);
    setCurrentTurn(1);
  };

  const returnToMenu = () => {
    setGamePhase('START');
    setPlayers([]);
    setDeck([]);
    setDiscardPile([]);
    setDrawnCard(null);
    setActivePower(null);
    setCurrentTurn(0);
    setTimer(0);
    setTurnTimer(15);
    setAnimationEvent(null);
    setSelections([]);
    setIsPaused(false);
  };

  return { 
    deck, discardPile, players, drawnCard, gamePhase, currentTurn,  
    animationEvent, selections, activePower, timer, turnTimer, isPaused, setIsPaused, 
    startGame, completeDealing, endMemorizePhase, drawFromDeck, discardDrawnCard, 
    swapDrawnCard, handleCardPress: swapDrawnCard, 
    finalizePower, returnToMenu,
    calculateScores: () => {
        const pScore = players[0]?.hand.reduce((s, c) => s + getCardValue(c), 0) || 0;
        const bScore = players[1]?.hand.reduce((s, c) => s + getCardValue(c), 0) || 0;
        return { pScore, bScore, winner: pScore < bScore ? "PLAYER" : pScore > bScore ? "BOT" : "DRAW" };
    }
  };
};