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

// A complete move
export interface Move {
  tiles: PlacedTile[];        // Tiles being placed
  direction: Direction;
  mainWord: string;           // The main word formed
  crossWords: string[];       // Any cross words formed
  score: number;
  startPosition: Position;    // Where the main word starts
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
