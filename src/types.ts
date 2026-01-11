// Position on the board
export interface Position {
  row: number;
  col: number;
}

// A tile on the board or in hand
export interface Tile {
  letter: string;      // The letter (A-Z)
  isBlank: boolean;    // True if this is a blank tile representing this letter
}

// Bonus square types (Crossplay terminology)
export const BonusType = {
  None: 'none',
  DoubleLetter: '2L',
  TripleLetter: '3L',
  DoubleWord: '2W',
  TripleWord: '3W',
  Center: 'CENTER'  // Starting square, no bonus
} as const;

export type BonusType = typeof BonusType[keyof typeof BonusType];

// A cell on the board
export interface Cell {
  tile: Tile | null;
  bonus: BonusType;
}

// Direction of word placement
export const Direction = {
  Horizontal: 'horizontal',
  Vertical: 'vertical'
} as const;

export type Direction = typeof Direction[keyof typeof Direction];

// A placed tile in a move
export interface PlacedTile {
  position: Position;
  tile: Tile;
}

// Move type discriminator
export type MoveType = 'play' | 'swap';

// A complete move (word play or tile swap)
export interface Move {
  moveType: MoveType;           // 'play' for word placement, 'swap' for tile exchange
  tiles: PlacedTile[];          // Tiles being placed (empty for swap)
  direction: Direction;
  mainWord: string;             // The main word formed (empty for swap)
  crossWords: string[];         // Any cross words formed (empty for swap)
  score: number;                // Points scored (0 for swap)
  strategicScore?: number;      // Score after applying strategic adjustments
  startPosition: Position;      // Where the main word starts
  tilesToSwap?: Tile[];         // For swap moves: tiles to exchange
}

// Board state
export interface BoardState {
  cells: Cell[][];
}

// Hand tiles - can include blanks represented as '?'
export type Hand = Tile[];

// Trie node for dictionary
export interface TrieNode {
  children: Map<string, TrieNode>;
  isWord: boolean;
}

// Cross-check info for a position
export interface CrossCheck {
  validLetters: Set<string>;  // Letters that form valid cross words
  crossScore: number;         // Score contribution from existing perpendicular tiles
}

// Strategy weights for move evaluation
export interface StrategyWeights {
  blankPenalty: number;              // Points deducted per blank used (default: 0)
  quSeparationPenalty: number;       // Penalty for separating Q and U (default: 0)
  bonusProtectionMultiplier: number; // Multiplier for net bonus protection (default: 0)
  hotspotPenaltyMultiplier: number;  // Multiplier for hotspot penalties (default: 0)
  // Tile-tracking based strategies
  vowelBalancePenalty: number;       // Penalty for poor vowel/consonant balance after move (default: 0)
  sTileValue: number;                // Extra value for keeping S tiles when scarce (default: 0)
  endgameAggression: number;         // Score multiplier in endgame - prioritize points over retention (default: 0)
}

// A saved game state
export interface SavedGame {
  id: string;                        // Unique identifier
  name: string;                      // Display name (derived from words on board)
  board: (Tile | null)[][];          // Serialized board tiles
  hand: string;                      // Hand input string
  createdAt: number;                 // Timestamp when created
  updatedAt: number;                 // Timestamp when last modified
}

// Tile tracking for strategic analysis
export interface TileTrackingInfo {
  played: Record<string, number>;    // Tiles visible on board
  inHand: Record<string, number>;    // Your rack
  unseen: Record<string, number>;    // Bag + opponent's rack
  totalUnseen: number;               // Total unseen tiles remaining
}
