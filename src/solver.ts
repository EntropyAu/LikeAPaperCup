// =============================================================================
// Appel-Jacobson Solver - Provably exhaustive move generation
// Based on "The World's Fastest Scrabble Program" by Appel & Jacobson (1988)
// =============================================================================

import { BOARD_SIZE, getTile, isBoardEmpty, isValidPosition } from "./board";
import type { Dictionary } from "./dictionary";
import { calculateMoveScore } from "./scoring";
import type { BoardState, Hand, Move, PlacedTile, Position, TrieNode } from "./types";
import { Direction } from "./types";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export class AppelJacobsonSolver {
  private dictionary: Dictionary;
  private board: BoardState;
  private hand: Hand;
  private moves: Move[] = [];
  private crossCheckCache: Map<string, Set<string>> = new Map();

  constructor(dictionary: Dictionary, board: BoardState, hand: Hand) {
    this.dictionary = dictionary;
    this.board = board;
    this.hand = hand;
  }

  findBestMove(): Move | null {
    this.moves = [];
    this.crossCheckCache.clear();

    if (isBoardEmpty(this.board)) {
      this.generateFirstMoves();
    } else {
      // Precompute cross-checks for all empty squares
      this.precomputeCrossChecks();

      // For each row, generate horizontal moves
      for (let row = 0; row < BOARD_SIZE; row++) {
        this.generateMovesForRow(row, Direction.Horizontal);
      }

      // For each column, generate vertical moves
      for (let col = 0; col < BOARD_SIZE; col++) {
        this.generateMovesForColumn(col, Direction.Vertical);
      }
    }

    this.moves.sort((a, b) => b.score - a.score);
    return this.moves.length > 0 ? this.moves[0] : null;
  }

  findAllMoves(): Move[] {
    this.findBestMove();
    return this.moves;
  }

  // Precompute which letters are valid at each empty position (based on cross-words)
  private precomputeCrossChecks(): void {
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        const pos = { row, col };
        if (getTile(this.board, pos)) continue;

        // Check vertical cross-word constraints (for horizontal plays)
        const hKey = `H:${row},${col}`;
        this.crossCheckCache.set(hKey, this.computeCrossCheck(pos, Direction.Horizontal));

        // Check horizontal cross-word constraints (for vertical plays)
        const vKey = `V:${row},${col}`;
        this.crossCheckCache.set(vKey, this.computeCrossCheck(pos, Direction.Vertical));
      }
    }
  }

  // Compute valid letters for a position based on perpendicular word constraints
  private computeCrossCheck(pos: Position, mainDirection: Direction): Set<string> {
    const crossDir = mainDirection === Direction.Horizontal ? Direction.Vertical : Direction.Horizontal;
    const dRow = crossDir === Direction.Vertical ? 1 : 0;
    const dCol = crossDir === Direction.Horizontal ? 1 : 0;

    // Find tiles before and after in cross direction
    let before = "";
    let p = { row: pos.row - dRow, col: pos.col - dCol };
    while (isValidPosition(p) && getTile(this.board, p)) {
      before = getTile(this.board, p)!.letter + before;
      p = { row: p.row - dRow, col: p.col - dCol };
    }

    let after = "";
    p = { row: pos.row + dRow, col: pos.col + dCol };
    while (isValidPosition(p) && getTile(this.board, p)) {
      after += getTile(this.board, p)!.letter;
      p = { row: p.row + dRow, col: p.col + dCol };
    }

    // If no adjacent tiles, any letter is valid
    if (before.length === 0 && after.length === 0) {
      return new Set(ALPHABET);
    }

    // Find which letters form valid cross words
    const validLetters = new Set<string>();
    for (const letter of ALPHABET) {
      const crossWord = before + letter + after;
      if (this.dictionary.isWord(crossWord)) {
        validLetters.add(letter);
      }
    }
    return validLetters;
  }

  // Get cross-check set for a position
  private getCrossCheck(pos: Position, direction: Direction): Set<string> {
    const key = `${direction === Direction.Horizontal ? "H" : "V"}:${pos.row},${pos.col}`;
    return this.crossCheckCache.get(key) || new Set(ALPHABET);
  }

  // Generate moves for first play (must go through center)
  private generateFirstMoves(): void {
    const center = 7;

    // Try horizontal words through center
    for (let startCol = Math.max(0, center - this.hand.length + 1); startCol <= center; startCol++) {
      this.generateFirstWord({ row: center, col: startCol }, Direction.Horizontal, [], this.getHandLetterCounts(), "");
    }

    // Try vertical words through center
    for (let startRow = Math.max(0, center - this.hand.length + 1); startRow <= center; startRow++) {
      this.generateFirstWord({ row: startRow, col: center }, Direction.Vertical, [], this.getHandLetterCounts(), "");
    }
  }

  // Get letter counts from hand (for efficient tile tracking)
  private getHandLetterCounts(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const tile of this.hand) {
      const key = tile.isBlank ? "?" : tile.letter;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }

  // Remove a tile from hand counts
  private removeTileFromHand(hand: Map<string, number>, letter: string, isBlank: boolean): Map<string, number> {
    const newHand = new Map(hand);
    const key = isBlank ? "?" : letter;
    const count = newHand.get(key) || 0;
    if (count <= 1) {
      newHand.delete(key);
    } else {
      newHand.set(key, count - 1);
    }
    return newHand;
  }

  // Check if hand has a specific letter (or blank)
  private handHas(hand: Map<string, number>, letter: string): { has: boolean; useBlank: boolean } {
    if (hand.has(letter)) {
      return { has: true, useBlank: false };
    }
    if (hand.has("?")) {
      return { has: true, useBlank: true };
    }
    return { has: false, useBlank: false };
  }

  // Generate first word (recursive)
  private generateFirstWord(
    pos: Position,
    direction: Direction,
    placedTiles: PlacedTile[],
    hand: Map<string, number>,
    word: string,
  ): void {
    const dRow = direction === Direction.Vertical ? 1 : 0;
    const dCol = direction === Direction.Horizontal ? 1 : 0;
    const center = 7;

    // Check if we've passed the center
    const passedCenter = direction === Direction.Horizontal ? pos.col > center : pos.row > center;

    // Check if word covers center
    const coversCenter = placedTiles.some((pt) => pt.position.row === center && pt.position.col === center);

    // Record valid words
    if (word.length >= 2 && coversCenter && this.dictionary.isWord(word)) {
      this.recordMove(placedTiles, direction, word);
    }

    // Stop if off board or past center without covering it
    if (!isValidPosition(pos)) return;
    if (passedCenter && !coversCenter) return;
    if (hand.size === 0) return;

    // Try each letter we can play
    const validNextLetters = this.dictionary.getValidNextLetters(word);

    for (const letter of validNextLetters) {
      const { has, useBlank } = this.handHas(hand, letter);
      if (!has) continue;

      const newHand = this.removeTileFromHand(hand, letter, useBlank);
      const newWord = word + letter;
      const placedTile: PlacedTile = {
        position: { ...pos },
        tile: { letter, isBlank: useBlank },
      };
      const newPlaced = [...placedTiles, placedTile];
      const nextPos = { row: pos.row + dRow, col: pos.col + dCol };

      this.generateFirstWord(nextPos, direction, newPlaced, newHand, newWord);
    }
  }

  // Generate all horizontal moves for a row
  private generateMovesForRow(row: number, direction: Direction): void {
    // Process left-to-right, finding anchors
    let lastAnchorCol = -1;

    for (let col = 0; col < BOARD_SIZE; col++) {
      const pos = { row, col };

      if (getTile(this.board, pos)) {
        // Filled square - not an anchor
        continue;
      }

      // Check if this is an anchor (adjacent to filled square)
      if (!this.isAnchor(pos)) continue;

      // Calculate left part limit: number of empty non-anchor squares to the left
      let leftLimit = 0;
      for (let c = col - 1; c > lastAnchorCol && c >= 0; c--) {
        if (getTile(this.board, { row, col: c })) break;
        if (this.isAnchor({ row, col: c })) break;
        leftLimit++;
      }

      // Generate all moves with this anchor
      this.generateMovesFromAnchorAJ(pos, direction, leftLimit);

      lastAnchorCol = col;
    }
  }

  // Generate all vertical moves for a column
  private generateMovesForColumn(col: number, direction: Direction): void {
    let lastAnchorRow = -1;

    for (let row = 0; row < BOARD_SIZE; row++) {
      const pos = { row, col };

      if (getTile(this.board, pos)) continue;
      if (!this.isAnchor(pos)) continue;

      // Calculate up limit
      let upLimit = 0;
      for (let r = row - 1; r > lastAnchorRow && r >= 0; r--) {
        if (getTile(this.board, { row: r, col })) break;
        if (this.isAnchor({ row: r, col })) break;
        upLimit++;
      }

      this.generateMovesFromAnchorAJ(pos, direction, upLimit);

      lastAnchorRow = row;
    }
  }

  // Check if position is an anchor
  private isAnchor(pos: Position): boolean {
    if (getTile(this.board, pos)) return false;

    const neighbors = [
      { row: pos.row - 1, col: pos.col },
      { row: pos.row + 1, col: pos.col },
      { row: pos.row, col: pos.col - 1 },
      { row: pos.row, col: pos.col + 1 },
    ];

    for (const n of neighbors) {
      if (isValidPosition(n) && getTile(this.board, n)) {
        return true;
      }
    }
    return false;
  }

  // Core Appel-Jacobson: generate moves from anchor with left-part limit
  private generateMovesFromAnchorAJ(anchor: Position, direction: Direction, leftLimit: number): void {
    const dRow = direction === Direction.Vertical ? 1 : 0;
    const dCol = direction === Direction.Horizontal ? 1 : 0;

    // Check for existing tiles before anchor (left/up)
    let existingPrefix = "";
    let p = { row: anchor.row - dRow, col: anchor.col - dCol };
    while (isValidPosition(p) && getTile(this.board, p)) {
      existingPrefix = getTile(this.board, p)!.letter + existingPrefix;
      p = { row: p.row - dRow, col: p.col - dCol };
    }

    if (existingPrefix.length > 0) {
      // There's already a prefix on the board - just extend right
      // Get the trie node for the existing prefix to continue from
      const prefixNode = this.dictionary.getNodeAt(existingPrefix);
      if (prefixNode) {
        this.extendRightAJ(anchor, direction, [], this.getHandLetterCounts(), existingPrefix, prefixNode, true);
      }
    } else {
      // Generate left parts (prefixes from our hand) starting from trie root
      // Start placing tiles at the position just before the anchor
      const dRow = direction === Direction.Vertical ? 1 : 0;
      const dCol = direction === Direction.Horizontal ? 1 : 0;
      const firstLeftPos = { row: anchor.row - dRow, col: anchor.col - dCol };
      this.leftPartAJ(
        anchor,
        direction,
        leftLimit,
        [],
        this.getHandLetterCounts(),
        "",
        this.dictionary.getRoot(),
        firstLeftPos,
      );
    }
  }

  // Generate all valid left parts up to limit length
  // We build the prefix by placing tiles from the position just before the anchor, going leftward.
  // The trie is traversed in the same order tiles appear on the board (left to right).
  private leftPartAJ(
    anchor: Position,
    direction: Direction,
    limit: number,
    placedTiles: PlacedTile[], // Tiles placed so far, in board order (left to right)
    hand: Map<string, number>,
    partialWord: string, // Word built so far, matches board order
    node: TrieNode, // Current trie node after reading partialWord
    nextLeftPos: Position, // Next position to place a tile (going leftward from anchor)
  ): void {
    // Extend right from anchor with current left part
    this.extendRightAJ(anchor, direction, placedTiles, hand, partialWord, node, false);

    // If we can still extend left and have tiles, try adding letters
    if (limit > 0 && hand.size > 0 && isValidPosition(nextLeftPos)) {
      const dRow = direction === Direction.Vertical ? 1 : 0;
      const dCol = direction === Direction.Horizontal ? 1 : 0;

      // Check cross-check for this position
      const crossCheck = this.getCrossCheck(nextLeftPos, direction);

      // Try each letter that passes cross-check and we have in hand
      for (const letter of crossCheck) {
        const { has, useBlank } = this.handHas(hand, letter);
        if (!has) continue;

        // Check if this letter can start a word (or continue a prefix) in the trie
        // We need to find if there's a path through the trie where this letter comes BEFORE
        // the current partialWord. Since we're building left-to-right, we prepend to partialWord.
        const newWord = letter + partialWord;

        // Check if this new prefix exists in the trie
        const newNode = this.dictionary.getNodeAt(newWord);
        if (!newNode) continue;

        const newHand = this.removeTileFromHand(hand, letter, useBlank);
        const placedTile: PlacedTile = {
          position: { ...nextLeftPos },
          tile: { letter, isBlank: useBlank },
        };
        // Add to front since we're building left-to-right on the board
        const newPlaced = [placedTile, ...placedTiles];

        // Move to the next position leftward
        const nextPos = {
          row: nextLeftPos.row - dRow,
          col: nextLeftPos.col - dCol,
        };

        this.leftPartAJ(anchor, direction, limit - 1, newPlaced, newHand, newWord, newNode, nextPos);
      }
    }
  }

  // Extend right from anchor position
  private extendRightAJ(
    pos: Position,
    direction: Direction,
    placedTiles: PlacedTile[],
    hand: Map<string, number>,
    word: string,
    node: TrieNode,
    usedBoardTile: boolean,
  ): void {
    const dRow = direction === Direction.Vertical ? 1 : 0;
    const dCol = direction === Direction.Horizontal ? 1 : 0;

    // Off the board - record if valid
    if (!isValidPosition(pos)) {
      if (word.length >= 2 && placedTiles.length > 0 && usedBoardTile && node.isWord) {
        this.recordMove(placedTiles, direction, word);
      }
      return;
    }

    const existingTile = getTile(this.board, pos);

    if (existingTile) {
      // Use existing tile and continue
      const letter = existingTile.letter;
      const childNode = node.children.get(letter);

      if (childNode) {
        const newWord = word + letter;
        const nextPos = { row: pos.row + dRow, col: pos.col + dCol };
        this.extendRightAJ(nextPos, direction, placedTiles, hand, newWord, childNode, true);
      }
    } else {
      // Empty square - record current word if valid, then try extending
      if (word.length >= 2 && placedTiles.length > 0 && usedBoardTile && node.isWord) {
        this.recordMove(placedTiles, direction, word);
      }

      // Check if this position is adjacent to existing tiles (cross-word connection)
      const hasCrossConnection = this.hasCrossAdjacent(pos, direction);

      // Try placing each valid letter from hand by traversing trie children
      const crossCheck = this.getCrossCheck(pos, direction);

      for (const [letter, childNode] of node.children) {
        if (!crossCheck.has(letter)) continue;

        const { has, useBlank } = this.handHas(hand, letter);
        if (!has) continue;

        const newHand = this.removeTileFromHand(hand, letter, useBlank);
        const newWord = word + letter;
        const placedTile: PlacedTile = {
          position: { ...pos },
          tile: { letter, isBlank: useBlank },
        };
        const newPlaced = [...placedTiles, placedTile];
        const nextPos = { row: pos.row + dRow, col: pos.col + dCol };

        this.extendRightAJ(
          nextPos,
          direction,
          newPlaced,
          newHand,
          newWord,
          childNode,
          usedBoardTile || hasCrossConnection,
        );
      }

      // Also try NOT placing a tile here if we have no tiles or word is already valid
      // This handles the case where existing tiles continue after a gap
      // But wait - that's not legal in Scrabble. Words must be contiguous.
    }
  }

  // Check if position has adjacent tiles in cross direction
  private hasCrossAdjacent(pos: Position, mainDirection: Direction): boolean {
    const crossDir = mainDirection === Direction.Horizontal ? Direction.Vertical : Direction.Horizontal;
    const dRow = crossDir === Direction.Vertical ? 1 : 0;
    const dCol = crossDir === Direction.Horizontal ? 1 : 0;

    const before = { row: pos.row - dRow, col: pos.col - dCol };
    const after = { row: pos.row + dRow, col: pos.col + dCol };

    return (
      (isValidPosition(before) && getTile(this.board, before) !== null) ||
      (isValidPosition(after) && getTile(this.board, after) !== null)
    );
  }

  // Record a valid move
  private recordMove(placedTiles: PlacedTile[], direction: Direction, _word: string): void {
    if (placedTiles.length === 0) return;

    const scoreResult = calculateMoveScore(this.board, placedTiles, direction);

    // Validate main word
    if (!this.dictionary.isWord(scoreResult.mainWord)) return;

    // Validate all cross words
    for (const crossWord of scoreResult.crossWords) {
      if (!this.dictionary.isWord(crossWord)) return;
    }

    const move: Move = {
      moveType: "play",
      tiles: placedTiles,
      direction,
      mainWord: scoreResult.mainWord,
      crossWords: scoreResult.crossWords,
      score: scoreResult.totalScore,
      startPosition: placedTiles[0].position,
    };

    // Deduplicate
    const key = placedTiles
      .map((pt) => `${pt.position.row},${pt.position.col}:${pt.tile.letter}${pt.tile.isBlank ? "?" : ""}`)
      .sort()
      .join("|");

    if (
      !this.moves.some(
        (m) =>
          m.tiles
            .map((pt) => `${pt.position.row},${pt.position.col}:${pt.tile.letter}${pt.tile.isBlank ? "?" : ""}`)
            .sort()
            .join("|") === key,
      )
    ) {
      this.moves.push(move);
    }
  }
}

// Export solver functions
export function findBestMove(dictionary: Dictionary, board: BoardState, hand: Hand): Move | null {
  const solver = new AppelJacobsonSolver(dictionary, board, hand);
  return solver.findBestMove();
}

export function findAllMoves(dictionary: Dictionary, board: BoardState, hand: Hand): Move[] {
  const solver = new AppelJacobsonSolver(dictionary, board, hand);
  return solver.findAllMoves();
}
