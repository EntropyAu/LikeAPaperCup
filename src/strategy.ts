import { BonusType } from './types';
import type { BoardState, Move, Hand, Position, StrategyWeights, TileTrackingInfo, Tile } from './types';
import { getBonus, getTile, isValidPosition, BOARD_SIZE } from './board';
import { getLetterValue, TILE_COUNTS } from './scoring';

// Default strategy weights tuned for NYT Crossplay
// Crossplay has 3 blanks (vs 2 in Scrabble) and 30-point bingo (vs 50)
export function getDefaultWeights(): StrategyWeights {
  return {
    blankPenalty: 8,              // Blanks less precious with 3 in pool, but still valuable
    quSeparationPenalty: 5,       // Keep Q+U together when possible
    bonusProtectionMultiplier: 0.4, // Light defensive play
    hotspotPenaltyMultiplier: 0.4,  // Avoid setting up opponent
    vowelBalancePenalty: 3,       // Maintain playable rack
    sTileValue: 5,                // S tiles valuable for hooks
    endgameAggression: 5          // Prioritize points when bag is empty
  };
}

// Premium square values for strategic calculations
const BONUS_VALUES: Record<string, number> = {
  [BonusType.TripleWord]: 15,
  [BonusType.DoubleWord]: 8,
  [BonusType.TripleLetter]: 4,
  [BonusType.DoubleLetter]: 2,
  [BonusType.None]: 0,
  [BonusType.Center]: 0
};

// Hotspot penalty values (slightly lower than bonus values)
const HOTSPOT_PENALTY_VALUES: Record<string, number> = {
  [BonusType.TripleWord]: 10,
  [BonusType.DoubleWord]: 5,
  [BonusType.TripleLetter]: 3,
  [BonusType.DoubleLetter]: 1,
  [BonusType.None]: 0,
  [BonusType.Center]: 0
};

// Calculate penalty for using blank tiles
function calculateBlankPenalty(move: Move, weights: StrategyWeights): number {
  const blanksUsed = move.tiles.filter(pt => pt.tile.isBlank).length;
  return -blanksUsed * weights.blankPenalty;
}

// Calculate penalty for separating Q and U
function calculateQuPenalty(move: Move, hand: Hand, weights: StrategyWeights): number {
  // Check if hand has both real Q and real U tiles (not blanks)
  const handHasRealQ = hand.some(t => t.letter === 'Q' && !t.isBlank);
  const handHasRealU = hand.some(t => t.letter === 'U' && !t.isBlank);

  if (!handHasRealQ || !handHasRealU) {
    // Don't have both real Q and U, no synergy to break
    return 0;
  }

  // Check if move plays the real Q or real U (not blanks used as Q/U)
  const movePlaysRealQ = move.tiles.some(pt => pt.tile.letter === 'Q' && !pt.tile.isBlank);
  const movePlaysRealU = move.tiles.some(pt => pt.tile.letter === 'U' && !pt.tile.isBlank);

  // Penalty if playing one real tile without the other
  if ((movePlaysRealQ && !movePlaysRealU) || (movePlaysRealU && !movePlaysRealQ)) {
    return -weights.quSeparationPenalty;
  }

  return 0;
}

// Get adjacent positions
function getAdjacentPositions(pos: Position): Position[] {
  return [
    { row: pos.row - 1, col: pos.col },
    { row: pos.row + 1, col: pos.col },
    { row: pos.row, col: pos.col - 1 },
    { row: pos.row, col: pos.col + 1 }
  ].filter(isValidPosition);
}

// Check if a premium square becomes accessible after the move
// A square is "accessible" if it's empty and adjacent to a tile
function calculateBonusProtection(move: Move, board: BoardState, weights: StrategyWeights): number {
  // Create a set of positions that will have tiles after the move
  const occupiedAfterMove = new Set<string>();

  // Add existing tiles
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (getTile(board, { row, col })) {
        occupiedAfterMove.add(`${row},${col}`);
      }
    }
  }

  // Add tiles from the move
  for (const pt of move.tiles) {
    occupiedAfterMove.add(`${pt.position.row},${pt.position.col}`);
  }

  // Calculate premium squares that are now accessible vs were accessible before
  let openedValue = 0;
  let blockedValue = 0;

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const pos = { row, col };
      const posKey = `${row},${col}`;

      // Skip if position will be occupied
      if (occupiedAfterMove.has(posKey)) continue;

      const bonus = getBonus(board, pos);
      const bonusValue = BONUS_VALUES[bonus] || 0;
      if (bonusValue === 0) continue;

      const adjacent = getAdjacentPositions(pos);

      // Was accessible before? (adjacent to existing tile)
      const wasAccessible = adjacent.some(adj => getTile(board, adj) !== null);

      // Will be accessible after? (adjacent to tile including new ones)
      const willBeAccessible = adjacent.some(adj => occupiedAfterMove.has(`${adj.row},${adj.col}`));

      if (!wasAccessible && willBeAccessible) {
        // Newly opened premium square
        openedValue += bonusValue;
      }
    }
  }

  // Net value: positive if we blocked more than we opened
  return (blockedValue - openedValue) * weights.bonusProtectionMultiplier;
}

// Calculate hotspot penalty - tiles placed adjacent to open premium squares
function calculateHotspotPenalty(move: Move, board: BoardState, weights: StrategyWeights): number {
  let totalPenalty = 0;

  // Create a set of positions that will have tiles after the move
  const occupiedAfterMove = new Set<string>();
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (getTile(board, { row, col })) {
        occupiedAfterMove.add(`${row},${col}`);
      }
    }
  }
  for (const pt of move.tiles) {
    occupiedAfterMove.add(`${pt.position.row},${pt.position.col}`);
  }

  for (const pt of move.tiles) {
    const adjacent = getAdjacentPositions(pt.position);

    for (const adjPos of adjacent) {
      const adjKey = `${adjPos.row},${adjPos.col}`;

      // Skip if the adjacent position will be occupied
      if (occupiedAfterMove.has(adjKey)) continue;

      const bonus = getBonus(board, adjPos);
      const penaltyValue = HOTSPOT_PENALTY_VALUES[bonus] || 0;

      if (penaltyValue > 0) {
        // Factor in the letter value - high-value letters are worse to expose
        const letterValue = pt.tile.isBlank ? 0 : getLetterValue(pt.tile.letter);
        // Base penalty + scaled by letter value (0-10 range normalized)
        const letterFactor = 1 + (letterValue / 10);
        totalPenalty += penaltyValue * letterFactor;
      }
    }
  }

  return -totalPenalty * weights.hotspotPenaltyMultiplier;
}

// Calculate vowel/consonant balance penalty after a move
// Penalizes moves that leave the hand with poor balance (too many vowels or consonants)
function calculateVowelBalancePenalty(move: Move, hand: Hand, weights: StrategyWeights): number {
  if (weights.vowelBalancePenalty === 0) return 0;

  const vowelLetters = new Set(['A', 'E', 'I', 'O', 'U']);

  // Calculate remaining hand after move
  // Track played tiles - blanks are matched by isBlank flag, regular tiles by letter
  const playedTiles = move.tiles.map(pt => ({
    letter: pt.tile.letter,
    isBlank: pt.tile.isBlank
  }));

  const remainingHand = hand.filter(handTile => {
    // Find matching tile in played tiles
    const idx = playedTiles.findIndex(played => {
      if (played.isBlank && handTile.isBlank) {
        return true; // Match blank to blank
      }
      if (!played.isBlank && !handTile.isBlank && played.letter === handTile.letter) {
        return true; // Match regular tile by letter
      }
      return false;
    });

    if (idx !== -1) {
      playedTiles.splice(idx, 1); // Remove one instance
      return false;
    }
    return true;
  });

  if (remainingHand.length === 0) return 0; // Playing all tiles is good

  // Count vowels and consonants in remaining hand
  let vowels = 0;
  let consonants = 0;
  for (const tile of remainingHand) {
    if (tile.isBlank) continue; // Blanks are flexible
    if (vowelLetters.has(tile.letter)) {
      vowels++;
    } else {
      consonants++;
    }
  }

  const total = vowels + consonants;
  if (total === 0) return 0;

  // Ideal ratio is roughly 40% vowels (2 vowels in a 5-tile hand)
  const vowelRatio = vowels / total;
  const idealRatio = 0.4;

  // Penalty increases as we deviate from ideal
  // All vowels (1.0) or all consonants (0.0) gets max penalty
  const deviation = Math.abs(vowelRatio - idealRatio);
  const maxDeviation = Math.max(idealRatio, 1 - idealRatio); // 0.6

  // Normalize to 0-1 scale and apply weight
  const normalizedPenalty = deviation / maxDeviation;

  return -normalizedPenalty * weights.vowelBalancePenalty * total;
}

// Calculate penalty for playing S tiles when they're scarce
// S tiles are valuable for pluralization - penalize playing them when few remain
function calculateSTilePenalty(move: Move, board: BoardState, hand: Hand, weights: StrategyWeights): number {
  if (weights.sTileValue === 0) return 0;

  // Check if move uses an S tile (real S, not blank)
  const stilesUsed = move.tiles.filter(pt => pt.tile.letter === 'S' && !pt.tile.isBlank).length;
  if (stilesUsed === 0) return 0;

  // Track tiles to see how many S tiles remain
  const tracking = trackTiles(board, hand);
  const sRemaining = getUnseenCount(tracking, 'S');
  const sInHand = tracking.inHand['S'] || 0;

  // Calculate S tiles remaining AFTER this move
  const sAfterMove = sRemaining + sInHand - stilesUsed;

  // If plenty of S tiles will remain after the move, no penalty
  if (sAfterMove >= 3) return 0;

  // Penalty scales with scarcity (higher when fewer S tiles remain after move)
  // sAfterMove: 0 -> factor 1.0, 1 -> factor 0.67, 2 -> factor 0.33
  const scarcityFactor = 1 - (sAfterMove / 3);

  return -stilesUsed * weights.sTileValue * scarcityFactor;
}

// Calculate the strategic score for a move
export function calculateStrategicScore(
  move: Move,
  hand: Hand,
  board: BoardState,
  weights: StrategyWeights
): number {
  const tracking = trackTiles(board, hand);
  const inEndgame = isEndgame(tracking);

  // In endgame, most tile-retention strategies don't apply
  // Focus on raw scoring and maybe light defensive play
  if (inEndgame) {
    // Only apply hotspot penalty (still don't want to set up opponent for final moves)
    // but at reduced weight, and add endgame aggression bonus
    const hotspotPenalty = calculateHotspotPenalty(move, board, weights) * 0.5;
    const endgameBonus = move.score * (weights.endgameAggression / 10);
    return move.score + hotspotPenalty + endgameBonus;
  }

  // Normal game: apply all strategies
  const blankPenalty = calculateBlankPenalty(move, weights);
  const quPenalty = calculateQuPenalty(move, hand, weights);
  const bonusProtection = calculateBonusProtection(move, board, weights);
  const hotspotPenalty = calculateHotspotPenalty(move, board, weights);
  const vowelPenalty = calculateVowelBalancePenalty(move, hand, weights);
  const sTilePenalty = calculateSTilePenalty(move, board, hand, weights);

  return move.score + blankPenalty + quPenalty + bonusProtection + hotspotPenalty +
         vowelPenalty + sTilePenalty;
}

// Apply strategic scoring to all moves and sort by strategic score
export function applyStrategicScoring(
  moves: Move[],
  hand: Hand,
  board: BoardState,
  weights: StrategyWeights
): Move[] {
  for (const move of moves) {
    move.strategicScore = calculateStrategicScore(move, hand, board, weights);
  }

  // Sort by strategic score (descending)
  moves.sort((a, b) => (b.strategicScore ?? b.score) - (a.strategicScore ?? a.score));

  return moves;
}

// =============================================================================
// Tile Tracking
// =============================================================================

// Track tiles played, in hand, and unseen (bag + opponent)
export function trackTiles(board: BoardState, hand: Hand): TileTrackingInfo {
  // Start with full distribution
  const unseen: Record<string, number> = {};
  for (const [letter, count] of Object.entries(TILE_COUNTS)) {
    unseen[letter] = count;
  }

  const played: Record<string, number> = {};
  const inHand: Record<string, number> = {};

  // Subtract tiles on board
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const tile = getTile(board, { row, col });
      if (tile) {
        const key = tile.isBlank ? 'BLANK' : tile.letter;
        played[key] = (played[key] || 0) + 1;
        unseen[key] = (unseen[key] || 0) - 1;
      }
    }
  }

  // Subtract tiles in hand
  for (const tile of hand) {
    const key = tile.isBlank ? 'BLANK' : tile.letter;
    inHand[key] = (inHand[key] || 0) + 1;
    unseen[key] = (unseen[key] || 0) - 1;
  }

  const totalUnseen = Object.values(unseen).reduce((sum, count) => sum + Math.max(0, count), 0);

  return { played, inHand, unseen, totalUnseen };
}

// Get count of a specific tile remaining unseen
export function getUnseenCount(tracking: TileTrackingInfo, letter: string): number {
  return Math.max(0, tracking.unseen[letter] || 0);
}

// Check if we're in endgame (opponent likely has all remaining tiles)
export function isEndgame(tracking: TileTrackingInfo): boolean {
  return tracking.totalUnseen <= 7;
}

// Get vowel/consonant balance in unseen tiles
export function getUnseenBalance(tracking: TileTrackingInfo): { vowels: number; consonants: number } {
  const vowelLetters = ['A', 'E', 'I', 'O', 'U'];
  let vowels = 0;
  let consonants = 0;

  for (const [letter, count] of Object.entries(tracking.unseen)) {
    if (letter === 'BLANK') continue;
    const safeCount = Math.max(0, count);
    if (vowelLetters.includes(letter)) {
      vowels += safeCount;
    } else {
      consonants += safeCount;
    }
  }

  return { vowels, consonants };
}

// Check if high-value tiles are still unseen (useful for Q/U strategy)
export function getHighValueTilesUnseen(tracking: TileTrackingInfo): string[] {
  const highValueLetters = ['Q', 'Z', 'X', 'J', 'K'];
  return highValueLetters.filter(letter => getUnseenCount(tracking, letter) > 0);
}

// Check if all S tiles have been played (affects pluralization strategy)
export function getStilesRemaining(tracking: TileTrackingInfo): number {
  return getUnseenCount(tracking, 'S');
}

// Check if blanks are still available
export function getBlanksRemaining(tracking: TileTrackingInfo): number {
  return getUnseenCount(tracking, 'BLANK');
}

// =============================================================================
// Swap Move Generation
// =============================================================================

const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

// Evaluate how problematic a rack is (higher = worse, more reason to swap)
function evaluateRackProblems(hand: Hand): { score: number; issues: string[] } {
  const issues: string[] = [];
  let score = 0;

  // Count letters
  const letterCounts: Record<string, number> = {};
  let vowelCount = 0;
  let consonantCount = 0;
  let blankCount = 0;

  for (const tile of hand) {
    if (tile.isBlank) {
      blankCount++;
      continue;
    }
    const letter = tile.letter;
    letterCounts[letter] = (letterCounts[letter] || 0) + 1;
    if (VOWELS.has(letter)) {
      vowelCount++;
    } else {
      consonantCount++;
    }
  }

  // Check for Q without U
  if (letterCounts['Q'] && !letterCounts['U']) {
    score += 15;
    issues.push('Q without U');
  }

  // Check for too many vowels (4+)
  if (vowelCount >= 4) {
    score += (vowelCount - 3) * 5;
    issues.push(`${vowelCount} vowels`);
  }

  // Check for too many consonants (5+)
  if (consonantCount >= 5) {
    score += (consonantCount - 4) * 4;
    issues.push(`${consonantCount} consonants`);
  }

  // Check for duplicates (3+ of same letter)
  for (const [letter, count] of Object.entries(letterCounts)) {
    if (count >= 3) {
      score += (count - 2) * 6;
      issues.push(`${count}x ${letter}`);
    }
  }

  // V is the hardest consonant to use
  if (letterCounts['V'] && letterCounts['V'] >= 1) {
    // Only penalize V if rack is already troubled
    if (score > 0) {
      score += 3;
      issues.push('V tile');
    }
  }

  // W is also difficult
  if (letterCounts['W'] && letterCounts['W'] >= 2) {
    score += 4;
    issues.push(`${letterCounts['W']}x W`);
  }

  return { score, issues };
}

// Select which tiles to swap from a problematic rack
function selectTilesToSwap(hand: Hand): Tile[] {
  const toSwap: Tile[] = [];

  // Count letters
  const letterCounts: Record<string, number> = {};
  let vowelCount = 0;

  for (const tile of hand) {
    if (tile.isBlank) continue;
    const letter = tile.letter;
    letterCounts[letter] = (letterCounts[letter] || 0) + 1;
    if (VOWELS.has(letter)) vowelCount++;
  }

  // Create a working copy to track what we've decided to swap
  const swapCounts: Record<string, number> = {};

  // Priority 1: Q without U
  if (letterCounts['Q'] && !letterCounts['U']) {
    swapCounts['Q'] = 1;
  }

  // Priority 2: Duplicate vowels beyond 2
  for (const vowel of ['A', 'E', 'I', 'O', 'U']) {
    const count = letterCounts[vowel] || 0;
    if (count > 2) {
      swapCounts[vowel] = (swapCounts[vowel] || 0) + (count - 2);
    }
  }

  // Priority 3: V tiles (keep max 1 if rack is troubled)
  if ((letterCounts['V'] || 0) > 1) {
    swapCounts['V'] = (letterCounts['V'] || 0) - 1;
  }

  // Priority 4: Excess vowels if still > 3 after duplicates
  const remainingVowels = vowelCount - Object.entries(swapCounts)
    .filter(([l]) => VOWELS.has(l))
    .reduce((sum, [, c]) => sum + c, 0);

  if (remainingVowels > 3) {
    // Swap weakest vowels first: U, then O, then A
    for (const vowel of ['U', 'O', 'A']) {
      const available = (letterCounts[vowel] || 0) - (swapCounts[vowel] || 0);
      if (available > 0 && remainingVowels - (swapCounts[vowel] || 0) > 3) {
        swapCounts[vowel] = (swapCounts[vowel] || 0) + 1;
      }
    }
  }

  // Priority 5: Duplicate consonants beyond 2
  for (const [letter, count] of Object.entries(letterCounts)) {
    if (VOWELS.has(letter)) continue;
    if (letter === 'S') continue; // Never swap S
    if (count > 2) {
      swapCounts[letter] = (swapCounts[letter] || 0) + (count - 2);
    }
  }

  // Convert swapCounts to actual tiles
  const usedFromHand: Set<number> = new Set();

  for (const [letter, count] of Object.entries(swapCounts)) {
    let swapped = 0;
    for (let i = 0; i < hand.length && swapped < count; i++) {
      if (usedFromHand.has(i)) continue;
      const tile = hand[i];
      if (!tile.isBlank && tile.letter === letter) {
        toSwap.push(tile);
        usedFromHand.add(i);
        swapped++;
      }
    }
  }

  return toSwap;
}

// Generate a swap move if conditions warrant it
export function generateSwapMove(
  hand: Hand,
  board: BoardState,
  bestPlayScore: number
): Move | null {
  const tracking = trackTiles(board, hand);

  // Can't swap in endgame (need 7+ tiles in bag)
  if (tracking.totalUnseen < 7) {
    return null;
  }

  // Don't suggest swap if good plays available
  if (bestPlayScore >= 20) {
    return null;
  }

  // Evaluate rack problems
  const { score: problemScore, issues } = evaluateRackProblems(hand);

  // Need significant rack problems to suggest swap
  // Lower threshold if best play is very weak
  const threshold = bestPlayScore < 10 ? 8 : 12;

  if (problemScore < threshold) {
    return null;
  }

  // Select tiles to swap
  const tilesToSwap = selectTilesToSwap(hand);

  if (tilesToSwap.length === 0) {
    return null;
  }

  // Calculate strategic score for the swap
  // Base value represents expected improvement from fresh tiles
  // Higher problem score = more value in swapping
  const swapValue = 15 + Math.min(problemScore / 2, 10);

  const swapMove: Move = {
    moveType: 'swap',
    tiles: [],
    direction: 'horizontal' as const,
    mainWord: `SWAP ${tilesToSwap.length}`,
    crossWords: issues,
    score: 0,
    strategicScore: swapValue,
    startPosition: { row: 0, col: 0 },
    tilesToSwap
  };

  return swapMove;
}
