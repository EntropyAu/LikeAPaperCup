import { Direction } from './types';
import type { BoardState, Position, Move, PlacedTile, Hand, CrossCheck } from './types';
import { getTile, isValidPosition, isBoardEmpty, BOARD_SIZE } from './board';
import { Dictionary } from './dictionary';
import { calculateMoveScore } from './scoring';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export class Solver {
  private dictionary: Dictionary;
  private board: BoardState;
  private hand: Hand;
  private moves: Move[] = [];

  constructor(dictionary: Dictionary, board: BoardState, hand: Hand) {
    this.dictionary = dictionary;
    this.board = board;
    this.hand = hand;
  }

  findBestMove(): Move | null {
    this.moves = [];

    if (isBoardEmpty(this.board)) {
      // First move must go through center
      this.generateFirstMoves();
    } else {
      // Find all anchor squares and generate moves from them
      const anchors = this.findAnchors();
      for (const anchor of anchors) {
        this.generateMovesFromAnchor(anchor, Direction.Horizontal);
        this.generateMovesFromAnchor(anchor, Direction.Vertical);
      }
    }

    // Sort by score and return the best
    this.moves.sort((a, b) => b.score - a.score);
    return this.moves.length > 0 ? this.moves[0] : null;
  }

  findAllMoves(): Move[] {
    this.findBestMove();
    return this.moves;
  }

  // Find anchor squares - empty squares adjacent to filled squares
  private findAnchors(): Position[] {
    const anchors: Position[] = [];
    const seen = new Set<string>();

    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (getTile(this.board, { row, col })) continue; // Skip filled squares

        // Check if adjacent to a filled square
        const neighbors = [
          { row: row - 1, col },
          { row: row + 1, col },
          { row, col: col - 1 },
          { row, col: col + 1 }
        ];

        for (const n of neighbors) {
          if (isValidPosition(n) && getTile(this.board, n)) {
            const key = `${row},${col}`;
            if (!seen.has(key)) {
              seen.add(key);
              anchors.push({ row, col });
            }
            break;
          }
        }
      }
    }

    return anchors;
  }

  // Generate moves for the first play (must go through center)
  private generateFirstMoves(): void {
    const center: Position = { row: 7, col: 7 };

    // Try horizontal words that go through center
    for (let startCol = Math.max(0, 7 - this.hand.length + 1); startCol <= 7; startCol++) {
      this.generateWord(
        { row: 7, col: startCol },
        Direction.Horizontal,
        [],
        [...this.hand],
        '',
        center
      );
    }

    // Try vertical words that go through center
    for (let startRow = Math.max(0, 7 - this.hand.length + 1); startRow <= 7; startRow++) {
      this.generateWord(
        { row: startRow, col: 7 },
        Direction.Vertical,
        [],
        [...this.hand],
        '',
        center
      );
    }
  }

  // Generate moves starting from an anchor in a given direction
  private generateMovesFromAnchor(anchor: Position, direction: Direction): void {
    // Calculate cross-checks for all positions
    const crossChecks = this.calculateCrossChecks(direction);

    // Find how far left/up we can extend (prefix)
    const prefixLimit = this.getPrefixLimit(anchor, direction);

    // Generate all possible prefixes and extend from anchor
    this.generateWithPrefix(anchor, direction, prefixLimit, crossChecks);
  }

  // Calculate which letters can be placed at each position based on cross-words
  private calculateCrossChecks(mainDirection: Direction): Map<string, CrossCheck> {
    const checks = new Map<string, CrossCheck>();
    const crossDir = mainDirection === Direction.Horizontal ? Direction.Vertical : Direction.Horizontal;

    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        const pos = { row, col };
        if (getTile(this.board, pos)) continue; // Skip filled

        const check = this.getCrossCheck(pos, crossDir);
        checks.set(`${row},${col}`, check);
      }
    }

    return checks;
  }

  // Get valid letters for a position based on cross-word constraints
  private getCrossCheck(pos: Position, crossDirection: Direction): CrossCheck {
    const dRow = crossDirection === Direction.Vertical ? 1 : 0;
    const dCol = crossDirection === Direction.Horizontal ? 1 : 0;

    // Find tiles above/before and below/after in cross direction
    let before = '';
    let after = '';

    // Look backward
    let p = { row: pos.row - dRow, col: pos.col - dCol };
    while (isValidPosition(p) && getTile(this.board, p)) {
      before = getTile(this.board, p)!.letter + before;
      p = { row: p.row - dRow, col: p.col - dCol };
    }

    // Look forward
    p = { row: pos.row + dRow, col: pos.col + dCol };
    while (isValidPosition(p) && getTile(this.board, p)) {
      after += getTile(this.board, p)!.letter;
      p = { row: p.row + dRow, col: p.col + dCol };
    }

    // If no adjacent tiles in cross direction, any letter is valid
    if (before.length === 0 && after.length === 0) {
      return { validLetters: new Set(ALPHABET), crossScore: 0 };
    }

    // Find which letters form valid cross words
    const validLetters = new Set<string>();
    for (const letter of ALPHABET) {
      const crossWord = before + letter + after;
      if (this.dictionary.isWord(crossWord)) {
        validLetters.add(letter);
      }
    }

    return { validLetters, crossScore: 0 }; // Cross score calculated during move scoring
  }

  // Get how many empty squares before anchor we can use for prefix
  private getPrefixLimit(anchor: Position, direction: Direction): number {
    const dRow = direction === Direction.Vertical ? -1 : 0;
    const dCol = direction === Direction.Horizontal ? -1 : 0;

    let count = 0;
    let pos = { row: anchor.row + dRow, col: anchor.col + dCol };

    while (isValidPosition(pos) && !getTile(this.board, pos)) {
      // Also check that this isn't an anchor itself (adjacent to tiles in cross direction)
      const crossDir = direction === Direction.Horizontal ? Direction.Vertical : Direction.Horizontal;
      const cdRow = crossDir === Direction.Vertical ? 1 : 0;
      const cdCol = crossDir === Direction.Horizontal ? 1 : 0;

      const hasAbove = isValidPosition({ row: pos.row - cdRow, col: pos.col - cdCol }) &&
        getTile(this.board, { row: pos.row - cdRow, col: pos.col - cdCol });
      const hasBelow = isValidPosition({ row: pos.row + cdRow, col: pos.col + cdCol }) &&
        getTile(this.board, { row: pos.row + cdRow, col: pos.col + cdCol });

      if (hasAbove || hasBelow) break;

      count++;
      if (count >= this.hand.length - 1) break; // Can't use all tiles for prefix
      pos = { row: pos.row + dRow, col: pos.col + dCol };
    }

    return count;
  }

  // Generate moves with varying prefix lengths
  private generateWithPrefix(
    anchor: Position,
    direction: Direction,
    maxPrefixLen: number,
    crossChecks: Map<string, CrossCheck>
  ): void {
    const dRow = direction === Direction.Vertical ? 1 : 0;
    const dCol = direction === Direction.Horizontal ? 1 : 0;

    // Check if there are tiles before the anchor (existing prefix)
    let existingPrefix = '';
    let prefixStart = anchor;
    let p = { row: anchor.row - dRow, col: anchor.col - dCol };

    while (isValidPosition(p) && getTile(this.board, p)) {
      existingPrefix = getTile(this.board, p)!.letter + existingPrefix;
      prefixStart = p;
      p = { row: p.row - dRow, col: p.col - dCol };
    }

    if (existingPrefix.length > 0) {
      // Extend from existing prefix - already connected to board tiles
      this.extendRight(anchor, direction, [], [...this.hand], existingPrefix, crossChecks, prefixStart, true);
    } else {
      // Generate new prefixes of various lengths
      for (let prefixLen = 0; prefixLen <= Math.min(maxPrefixLen, this.hand.length - 1); prefixLen++) {
        if (prefixLen === 0) {
          // Start directly at anchor
          this.extendRight(anchor, direction, [], [...this.hand], '', crossChecks, anchor);
        } else {
          // Generate prefixes and then extend
          const startPos = {
            row: anchor.row - prefixLen * dRow,
            col: anchor.col - prefixLen * dCol
          };
          this.generatePrefix(startPos, anchor, direction, [], [...this.hand], '', crossChecks);
        }
      }
    }
  }

  // Generate prefix tiles leading up to anchor
  private generatePrefix(
    pos: Position,
    anchor: Position,
    direction: Direction,
    placedTiles: PlacedTile[],
    remainingHand: Hand,
    currentPrefix: string,
    crossChecks: Map<string, CrossCheck>,
    hasConnection: boolean = false
  ): void {
    const dRow = direction === Direction.Vertical ? 1 : 0;
    const dCol = direction === Direction.Horizontal ? 1 : 0;

    // If we've reached the anchor, start extending right
    if (pos.row === anchor.row && pos.col === anchor.col) {
      this.extendRight(anchor, direction, placedTiles, remainingHand, currentPrefix, crossChecks,
        placedTiles.length > 0 ? placedTiles[0].position : anchor, hasConnection);
      return;
    }

    const posKey = `${pos.row},${pos.col}`;
    const crossCheck = crossChecks.get(posKey);
    if (!crossCheck) return;

    // Check if this position has cross-adjacent tiles
    const formsCrossWord = this.hasCrossAdjacent(pos, direction);

    // Try each tile in hand
    for (let i = 0; i < remainingHand.length; i++) {
      const tile = remainingHand[i];
      const lettersToTry = tile.isBlank ? ALPHABET : [tile.letter];

      for (const letter of lettersToTry) {
        if (!crossCheck.validLetters.has(letter)) continue;

        const newPrefix = currentPrefix + letter;
        if (!this.dictionary.isPrefix(newPrefix)) continue;

        const placedTile: PlacedTile = {
          position: { ...pos },
          tile: { letter, isBlank: tile.isBlank }
        };

        const newHand = [...remainingHand.slice(0, i), ...remainingHand.slice(i + 1)];
        const newPlaced = [...placedTiles, placedTile];

        const nextPos = { row: pos.row + dRow, col: pos.col + dCol };
        this.generatePrefix(nextPos, anchor, direction, newPlaced, newHand, newPrefix, crossChecks, hasConnection || formsCrossWord);
      }
    }
  }

  // Check if a position has adjacent tiles in the cross direction
  private hasCrossAdjacent(pos: Position, mainDirection: Direction): boolean {
    const crossDir = mainDirection === Direction.Horizontal ? Direction.Vertical : Direction.Horizontal;
    const dRow = crossDir === Direction.Vertical ? 1 : 0;
    const dCol = crossDir === Direction.Horizontal ? 1 : 0;

    const above = { row: pos.row - dRow, col: pos.col - dCol };
    const below = { row: pos.row + dRow, col: pos.col + dCol };

    return (isValidPosition(above) && getTile(this.board, above) !== null) ||
           (isValidPosition(below) && getTile(this.board, below) !== null);
  }

  // Extend word to the right/down from current position
  private extendRight(
    pos: Position,
    direction: Direction,
    placedTiles: PlacedTile[],
    remainingHand: Hand,
    currentWord: string,
    crossChecks: Map<string, CrossCheck>,
    wordStart: Position,
    usedExistingTile: boolean = false
  ): void {
    const dRow = direction === Direction.Vertical ? 1 : 0;
    const dCol = direction === Direction.Horizontal ? 1 : 0;

    // Check if we're at a valid position
    if (!isValidPosition(pos)) {
      // End of board - check if we have a valid word that connects to existing tiles
      if (currentWord.length >= 2 && placedTiles.length > 0 && usedExistingTile && this.dictionary.isWord(currentWord)) {
        this.recordMove(placedTiles, direction, currentWord, wordStart);
      }
      return;
    }

    const existingTile = getTile(this.board, pos);

    if (existingTile) {
      // There's already a tile here - use it and continue
      const newWord = currentWord + existingTile.letter;
      if (this.dictionary.isPrefix(newWord)) {
        const nextPos = { row: pos.row + dRow, col: pos.col + dCol };
        this.extendRight(nextPos, direction, placedTiles, remainingHand, newWord, crossChecks, wordStart, true);
      }
    } else {
      // Empty square - try placing tiles

      // First, check if current word is valid (if we've placed any tiles and connected to existing)
      if (currentWord.length >= 2 && placedTiles.length > 0 && usedExistingTile && this.dictionary.isWord(currentWord)) {
        this.recordMove(placedTiles, direction, currentWord, wordStart);
      }

      // If we have tiles left, try extending
      if (remainingHand.length > 0) {
        const posKey = `${pos.row},${pos.col}`;
        const crossCheck = crossChecks.get(posKey);
        if (!crossCheck) return;

        // Check if this position has cross-adjacent tiles (forms a cross-word)
        const formsCrossWord = this.hasCrossAdjacent(pos, direction);

        for (let i = 0; i < remainingHand.length; i++) {
          const tile = remainingHand[i];
          const lettersToTry = tile.isBlank ? ALPHABET : [tile.letter];

          for (const letter of lettersToTry) {
            if (!crossCheck.validLetters.has(letter)) continue;

            const newWord = currentWord + letter;
            if (!this.dictionary.isPrefix(newWord)) continue;

            const placedTile: PlacedTile = {
              position: { ...pos },
              tile: { letter, isBlank: tile.isBlank }
            };

            const newHand = [...remainingHand.slice(0, i), ...remainingHand.slice(i + 1)];
            const newPlaced = [...placedTiles, placedTile];

            const nextPos = { row: pos.row + dRow, col: pos.col + dCol };
            // Mark as connected if we form a cross-word at this position
            this.extendRight(nextPos, direction, newPlaced, newHand, newWord, crossChecks, wordStart, usedExistingTile || formsCrossWord);
          }
        }
      }
    }
  }

  // Generate words for first move (must contain center)
  private generateWord(
    pos: Position,
    direction: Direction,
    placedTiles: PlacedTile[],
    remainingHand: Hand,
    currentWord: string,
    mustContain: Position
  ): void {
    const dRow = direction === Direction.Vertical ? 1 : 0;
    const dCol = direction === Direction.Horizontal ? 1 : 0;

    if (!isValidPosition(pos)) {
      // End of board - check if valid
      if (this.isValidFirstMove(placedTiles, mustContain, currentWord)) {
        this.recordMove(placedTiles, direction, currentWord, placedTiles[0].position);
      }
      return;
    }

    // Check if current state is a valid word
    if (this.isValidFirstMove(placedTiles, mustContain, currentWord)) {
      this.recordMove(placedTiles, direction, currentWord, placedTiles[0].position);
    }

    // Try extending with each remaining tile
    if (remainingHand.length > 0) {
      for (let i = 0; i < remainingHand.length; i++) {
        const tile = remainingHand[i];
        const lettersToTry = tile.isBlank ? ALPHABET : [tile.letter];

        for (const letter of lettersToTry) {
          const newWord = currentWord + letter;
          if (!this.dictionary.isPrefix(newWord)) continue;

          const placedTile: PlacedTile = {
            position: { ...pos },
            tile: { letter, isBlank: tile.isBlank }
          };

          const newHand = [...remainingHand.slice(0, i), ...remainingHand.slice(i + 1)];
          const newPlaced = [...placedTiles, placedTile];

          const nextPos = { row: pos.row + dRow, col: pos.col + dCol };
          this.generateWord(nextPos, direction, newPlaced, newHand, newWord, mustContain);
        }
      }
    }
  }

  private isValidFirstMove(placedTiles: PlacedTile[], mustContain: Position, word: string): boolean {
    if (placedTiles.length < 2) return false;
    if (!this.dictionary.isWord(word)) return false;

    // Check that one tile is on the center
    return placedTiles.some(pt =>
      pt.position.row === mustContain.row && pt.position.col === mustContain.col
    );
  }

  // Record a valid move
  private recordMove(
    placedTiles: PlacedTile[],
    direction: Direction,
    _mainWord: string,
    startPosition: Position
  ): void {
    // Calculate score
    const scoreResult = calculateMoveScore(this.board, placedTiles, direction);

    // Validate that the actual main word (including any extending tiles) is valid
    if (!this.dictionary.isWord(scoreResult.mainWord)) {
      return;
    }

    // Validate all cross words are valid
    for (const crossWord of scoreResult.crossWords) {
      if (!this.dictionary.isWord(crossWord)) {
        return;
      }
    }

    const move: Move = {
      tiles: placedTiles,
      direction,
      mainWord: scoreResult.mainWord,
      crossWords: scoreResult.crossWords,
      score: scoreResult.totalScore,
      startPosition
    };

    // Avoid duplicates
    const key = placedTiles.map(pt => `${pt.position.row},${pt.position.col}:${pt.tile.letter}`).sort().join('|');
    if (!this.moves.some(m =>
      m.tiles.map(pt => `${pt.position.row},${pt.position.col}:${pt.tile.letter}`).sort().join('|') === key
    )) {
      this.moves.push(move);
    }
  }
}

export function findBestMove(dictionary: Dictionary, board: BoardState, hand: Hand): Move | null {
  const solver = new Solver(dictionary, board, hand);
  return solver.findBestMove();
}

export function findAllMoves(dictionary: Dictionary, board: BoardState, hand: Hand): Move[] {
  const solver = new Solver(dictionary, board, hand);
  return solver.findAllMoves();
}
