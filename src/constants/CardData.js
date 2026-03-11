export const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];

export const RANKS = [
  { label: 'A', value: 1 },
  { label: '2', value: 2 },
  { label: '3', value: 3 },
  { label: '4', value: 4 },
  { label: '5', value: 5 },
  { label: '6', value: 6 },
  { label: '7', value: 7 }, // Power Card: Spy
  { label: '8', value: 8 },
  { label: '9', value: 9 },
  { label: '10', value: 10 }, // Power Card: Peek
  { label: 'J', value: 11 },
  { label: 'Q', value: 12 }, // Power Card: Blind Swap (if implemented)
  { label: 'K', value: 13 }, // Power Card: Swap
];

export const createDeck = () => {
  let deck = [];
  SUITS.forEach(suit => {
    RANKS.forEach(rank => {
      deck.push({
        id: `${rank.label}-${suit}-${Math.random().toString(36).substr(2, 9)}`, // Collision-proof ID
        suit: suit,
        rank: rank.label,
        value: rank.value,
        isFaceUp: false, // 🔒 CRITICAL: Ensures cards start face down in deck
      });
    });
  });
  return deck;
};

export const shuffleDeck = (deck) => {
  let shuffled = [...deck];
  // Fisher-Yates Shuffle Algorithm
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};