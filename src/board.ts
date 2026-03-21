import type { BoardState, Cell, Position, Tile } from "./types";
import { BonusType } from "./types";

const BOARD_SIZE = 15;

// NYT Crossplay bonus square positions
// Positions are 0-indexed (row, col)
// Board has 180° rotational symmetry
const TRIPLE_WORD: [number, number][] = [
  [0, 3],
  [0, 11],
  [3, 0],
  [3, 14],
  [11, 0],
  [11, 14],
  [14, 3],
  [14, 11],
];

const DOUBLE_WORD: [number, number][] = [
  [1, 1],
  [1, 13],
  [3, 7],
  [7, 3],
  [7, 11],
  [11, 7],
  [13, 1],
  [13, 13],
];

const TRIPLE_LETTER: [number, number][] = [
  [0, 0],
  [0, 14],
  [1, 6],
  [1, 8],
  [4, 5],
  [4, 9],
  [5, 4],
  [5, 10],
  [6, 1],
  [6, 13],
  [8, 1],
  [8, 13],
  [9, 4],
  [9, 10],
  [10, 5],
  [10, 9],
  [13, 6],
  [13, 8],
  [14, 0],
  [14, 14],
];

const DOUBLE_LETTER: [number, number][] = [
  [0, 7],
  [2, 4],
  [2, 10],
  [3, 3],
  [3, 11],
  [4, 2],
  [4, 12],
  [5, 7],
  [7, 0],
  [7, 5],
  [7, 9],
  [7, 14],
  [9, 7],
  [10, 2],
  [10, 12],
  [11, 3],
  [11, 11],
  [12, 4],
  [12, 10],
  [14, 7],
];

function getBonusType(row: number, col: number): BonusType {
  // Center square
  if (row === 7 && col === 7) {
    return BonusType.Center;
  }

  if (TRIPLE_WORD.some(([r, c]) => r === row && c === col)) {
    return BonusType.TripleWord;
  }
  if (DOUBLE_WORD.some(([r, c]) => r === row && c === col)) {
    return BonusType.DoubleWord;
  }
  if (TRIPLE_LETTER.some(([r, c]) => r === row && c === col)) {
    return BonusType.TripleLetter;
  }
  if (DOUBLE_LETTER.some(([r, c]) => r === row && c === col)) {
    return BonusType.DoubleLetter;
  }

  return BonusType.None;
}

export function createEmptyBoard(): BoardState {
  const cells: Cell[][] = [];

  for (let row = 0; row < BOARD_SIZE; row++) {
    cells[row] = [];
    for (let col = 0; col < BOARD_SIZE; col++) {
      cells[row][col] = {
        tile: null,
        bonus: getBonusType(row, col),
      };
    }
  }

  return { cells };
}

export function getTile(board: BoardState, pos: Position): Tile | null {
  if (pos.row < 0 || pos.row >= BOARD_SIZE || pos.col < 0 || pos.col >= BOARD_SIZE) {
    return null;
  }
  return board.cells[pos.row][pos.col].tile;
}

export function setTile(board: BoardState, pos: Position, tile: Tile | null): void {
  if (pos.row >= 0 && pos.row < BOARD_SIZE && pos.col >= 0 && pos.col < BOARD_SIZE) {
    board.cells[pos.row][pos.col].tile = tile;
  }
}

export function isOccupied(board: BoardState, pos: Position): boolean {
  return getTile(board, pos) !== null;
}

export function getBonus(board: BoardState, pos: Position): BonusType {
  if (pos.row < 0 || pos.row >= BOARD_SIZE || pos.col < 0 || pos.col >= BOARD_SIZE) {
    return BonusType.None;
  }
  return board.cells[pos.row][pos.col].bonus;
}

export function isValidPosition(pos: Position): boolean {
  return pos.row >= 0 && pos.row < BOARD_SIZE && pos.col >= 0 && pos.col < BOARD_SIZE;
}

export function isBoardEmpty(board: BoardState): boolean {
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (board.cells[row][col].tile !== null) {
        return false;
      }
    }
  }
  return true;
}

export function cloneBoard(board: BoardState): BoardState {
  const cells: Cell[][] = [];
  for (let row = 0; row < BOARD_SIZE; row++) {
    cells[row] = [];
    for (let col = 0; col < BOARD_SIZE; col++) {
      const cell = board.cells[row][col];
      cells[row][col] = {
        tile: cell.tile ? { ...cell.tile } : null,
        bonus: cell.bonus,
      };
    }
  }
  return { cells };
}

export { BOARD_SIZE };
