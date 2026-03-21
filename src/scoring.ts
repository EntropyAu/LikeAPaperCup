import { getBonus, getTile, isValidPosition } from "./board";
import type { BoardState, PlacedTile, Position, Tile } from "./types";
import { BonusType, Direction } from "./types";

// NYT Crossplay letter values
const LETTER_VALUES: Record<string, number> = {
  A: 1,
  B: 4,
  C: 3,
  D: 2,
  E: 1,
  F: 4,
  G: 4,
  H: 3,
  I: 1,
  J: 10,
  K: 6,
  L: 2,
  M: 3,
  N: 1,
  O: 1,
  P: 3,
  Q: 10,
  R: 1,
  S: 1,
  T: 1,
  U: 2,
  V: 6,
  W: 5,
  X: 8,
  Y: 4,
  Z: 10,
};

// NYT Crossplay tile distribution (100 tiles total)
export const TILE_COUNTS: Record<string, number> = {
  BLANK: 3,
  A: 9,
  B: 2,
  C: 2,
  D: 4,
  E: 12,
  F: 2,
  G: 3,
  H: 3,
  I: 8,
  J: 1,
  K: 1,
  L: 4,
  M: 2,
  N: 5,
  O: 8,
  P: 2,
  Q: 1,
  R: 6,
  S: 5,
  T: 6,
  U: 3,
  V: 2,
  W: 2,
  X: 1,
  Y: 2,
  Z: 1,
};

// Bingo bonus for using all 7 tiles (Crossplay uses 30)
const BINGO_BONUS = 30;

export function getLetterValue(letter: string): number {
  return LETTER_VALUES[letter.toUpperCase()] || 0;
}

export function getTileValue(tile: Tile): number {
  // Blank tiles are worth 0 points
  if (tile.isBlank) {
    return 0;
  }
  return getLetterValue(tile.letter);
}

// Calculate score for a single word given the placed tiles and board state
// The placedPositions set contains positions of newly placed tiles (for bonus calculation)
export function calculateWordScore(
  board: BoardState,
  wordStart: Position,
  direction: Direction,
  placedPositions: Set<string>,
): { word: string; score: number } {
  let score = 0;
  let wordMultiplier = 1;
  let word = "";

  const dRow = direction === Direction.Vertical ? 1 : 0;
  const dCol = direction === Direction.Horizontal ? 1 : 0;

  let pos = { ...wordStart };

  while (isValidPosition(pos)) {
    const tile = getTile(board, pos);
    if (!tile) break;

    word += tile.letter;
    const posKey = `${pos.row},${pos.col}`;
    let letterScore = getTileValue(tile);

    // Apply bonuses only for newly placed tiles
    if (placedPositions.has(posKey)) {
      const bonus = getBonus(board, pos);

      switch (bonus) {
        case BonusType.DoubleLetter:
          letterScore *= 2;
          break;
        case BonusType.TripleLetter:
          letterScore *= 3;
          break;
        case BonusType.DoubleWord:
          wordMultiplier *= 2;
          break;
        case BonusType.TripleWord:
          wordMultiplier *= 3;
          break;
        // Center square has no bonus in Crossplay
      }
    }

    score += letterScore;
    pos = { row: pos.row + dRow, col: pos.col + dCol };
  }

  return { word, score: score * wordMultiplier };
}

// Calculate the total score for a move including all cross words
export function calculateMoveScore(
  board: BoardState,
  placedTiles: PlacedTile[],
  direction: Direction,
): { mainWord: string; crossWords: string[]; totalScore: number } {
  // Create a temporary board with the placed tiles
  const tempBoard = JSON.parse(JSON.stringify(board)) as BoardState;
  const placedPositions = new Set<string>();

  for (const pt of placedTiles) {
    tempBoard.cells[pt.position.row][pt.position.col].tile = pt.tile;
    placedPositions.add(`${pt.position.row},${pt.position.col}`);
  }

  // Find the start of the main word
  const mainWordStart = findWordStart(tempBoard, placedTiles[0].position, direction);
  const mainWordResult = calculateWordScore(tempBoard, mainWordStart, direction, placedPositions);

  let totalScore = mainWordResult.score;
  const crossWords: string[] = [];

  // Calculate cross words (perpendicular words formed by each placed tile)
  const crossDirection = direction === Direction.Horizontal ? Direction.Vertical : Direction.Horizontal;

  for (const pt of placedTiles) {
    const crossStart = findWordStart(tempBoard, pt.position, crossDirection);
    const crossResult = calculateWordScore(tempBoard, crossStart, crossDirection, placedPositions);

    // Only count cross words that are longer than 1 letter
    if (crossResult.word.length > 1) {
      crossWords.push(crossResult.word);
      totalScore += crossResult.score;
    }
  }

  // Add bingo bonus if all 7 tiles were used
  if (placedTiles.length === 7) {
    totalScore += BINGO_BONUS;
  }

  return {
    mainWord: mainWordResult.word,
    crossWords,
    totalScore,
  };
}

// Find the starting position of a word containing the given position
function findWordStart(board: BoardState, pos: Position, direction: Direction): Position {
  const dRow = direction === Direction.Vertical ? -1 : 0;
  const dCol = direction === Direction.Horizontal ? -1 : 0;

  let current = { ...pos };

  while (true) {
    const next = { row: current.row + dRow, col: current.col + dCol };
    if (!isValidPosition(next) || !getTile(board, next)) {
      break;
    }
    current = next;
  }

  return current;
}

// Get the word formed starting at a position in a direction
export function getWordAt(board: BoardState, start: Position, direction: Direction): string {
  let word = "";
  const dRow = direction === Direction.Vertical ? 1 : 0;
  const dCol = direction === Direction.Horizontal ? 1 : 0;

  let pos = { ...start };

  while (isValidPosition(pos)) {
    const tile = getTile(board, pos);
    if (!tile) break;
    word += tile.letter;
    pos = { row: pos.row + dRow, col: pos.col + dCol };
  }

  return word;
}
