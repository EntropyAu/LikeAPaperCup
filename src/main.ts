import './style.css';
import { BonusType, Direction } from './types';
import type { BoardState, Tile, Position, Move } from './types';
import { createEmptyBoard, setTile, BOARD_SIZE } from './board';
import { getDictionary } from './dictionary';
import { findAllMoves } from './solver';
import { getLetterValue } from './scoring';

// Local storage key
const STORAGE_KEY = 'scrabble-board-state';

// Global state
let board: BoardState = createEmptyBoard();
let selectedCell: Position | null = null;
let currentMove: Move | null = null;
let dictionaryLoaded = false;

// Save board state to local storage
function saveBoard() {
  try {
    const data = JSON.stringify(board.cells.map(row =>
      row.map(cell => cell.tile)
    ));
    localStorage.setItem(STORAGE_KEY, data);
  } catch (e) {
    console.error('Failed to save board:', e);
  }
}

// Load board state from local storage
function loadBoard(): boolean {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) return false;

    const tiles: (Tile | null)[][] = JSON.parse(data);
    if (!Array.isArray(tiles) || tiles.length !== BOARD_SIZE) return false;

    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        const tile = tiles[row]?.[col];
        if (tile) {
          setTile(board, { row, col }, tile);
        }
      }
    }
    return true;
  } catch (e) {
    console.error('Failed to load board:', e);
    return false;
  }
}

// DOM Elements
const boardElement = document.getElementById('board')!;
const handInput = document.getElementById('hand-input') as HTMLInputElement;
const findMoveBtn = document.getElementById('find-move-btn')!;
const clearBoardBtn = document.getElementById('clear-board-btn')!;
const resultElement = document.getElementById('result')!;
const statusElement = document.getElementById('status')!;
const topMovesElement = document.getElementById('top-moves')!;

// Initialize the application
async function init() {
  loadBoard();
  renderBoard();
  setupEventListeners();
  await loadDictionary();
}

// Load the dictionary
async function loadDictionary() {
  setStatus('Loading dictionary...');
  try {
    const dictionary = getDictionary();
    await dictionary.load('/twl.txt');
    dictionaryLoaded = true;
    setStatus('Dictionary loaded. Ready to find moves!');
    findMoveBtn.removeAttribute('disabled');
  } catch (error) {
    setStatus('Error loading dictionary. Please refresh the page.');
    console.error(error);
  }
}

// Render the board
function renderBoard() {
  boardElement.innerHTML = '';

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const cell = board.cells[row][col];
      const cellElement = document.createElement('div');
      cellElement.className = 'cell';
      cellElement.dataset.row = row.toString();
      cellElement.dataset.col = col.toString();

      // Add bonus class
      if (!cell.tile) {
        cellElement.classList.add(`bonus-${cell.bonus.toLowerCase()}`);

        // Add bonus label
        if (cell.bonus !== BonusType.None) {
          const label = cell.bonus === BonusType.Center ? '★' : cell.bonus;
          cellElement.dataset.bonus = label;
        }
      }

      // Add tile if present
      if (cell.tile) {
        cellElement.classList.add('has-tile');
        if (cell.tile.isBlank) {
          cellElement.classList.add('blank-tile');
        }

        const letterSpan = document.createElement('span');
        letterSpan.className = 'letter';
        letterSpan.textContent = cell.tile.letter;

        const valueSpan = document.createElement('span');
        valueSpan.className = 'value';
        valueSpan.textContent = cell.tile.isBlank ? '0' : getLetterValue(cell.tile.letter).toString();

        cellElement.appendChild(letterSpan);
        cellElement.appendChild(valueSpan);
      }

      // Highlight selected cell
      if (selectedCell && selectedCell.row === row && selectedCell.col === col) {
        cellElement.classList.add('selected');
      }

      // Highlight suggested move
      if (currentMove) {
        const isPartOfMove = currentMove.tiles.some(
          pt => pt.position.row === row && pt.position.col === col
        );
        if (isPartOfMove) {
          cellElement.classList.add('suggested');
        }
      }

      cellElement.addEventListener('click', () => handleCellClick(row, col));
      boardElement.appendChild(cellElement);
    }
  }
}

// Handle cell click
function handleCellClick(row: number, col: number) {
  selectedCell = { row, col };
  renderBoard();
}

// Handle keyboard input for board (only when not in an input field)
function handleKeyDown(event: KeyboardEvent) {
  // Ignore if focus is on an input element
  const target = event.target as HTMLElement;
  if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
    return;
  }

  // Ignore if no cell is selected
  if (!selectedCell) return;

  // Ignore modifier key combinations (except for letters)
  if (event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }

  const key = event.key.toUpperCase();

  if (key === 'BACKSPACE' || key === 'DELETE') {
    event.preventDefault();
    setTile(board, selectedCell, null);
    saveBoard();
    renderBoard();
  } else if (key.length === 1 && key >= 'A' && key <= 'Z') {
    event.preventDefault();
    // All tiles placed on board are regular tiles (not blanks)
    setTile(board, selectedCell, { letter: key, isBlank: false });
    saveBoard();

    // Move selection to next cell
    if (selectedCell.col < BOARD_SIZE - 1) {
      selectedCell.col++;
    } else if (selectedCell.row < BOARD_SIZE - 1) {
      selectedCell.row++;
      selectedCell.col = 0;
    }
    renderBoard();
  } else if (key === 'ARROWUP' && selectedCell.row > 0) {
    event.preventDefault();
    selectedCell.row--;
    renderBoard();
  } else if (key === 'ARROWDOWN' && selectedCell.row < BOARD_SIZE - 1) {
    event.preventDefault();
    selectedCell.row++;
    renderBoard();
  } else if (key === 'ARROWLEFT' && selectedCell.col > 0) {
    event.preventDefault();
    selectedCell.col--;
    renderBoard();
  } else if (key === 'ARROWRIGHT' && selectedCell.col < BOARD_SIZE - 1) {
    event.preventDefault();
    selectedCell.col++;
    renderBoard();
  }
}

// Parse hand input
function parseHand(input: string): Tile[] {
  const tiles: Tile[] = [];
  for (const char of input.toUpperCase()) {
    if (char === '?') {
      tiles.push({ letter: '', isBlank: true });
    } else if (char >= 'A' && char <= 'Z') {
      tiles.push({ letter: char, isBlank: false });
    }
  }
  return tiles;
}

// Find the best move
function findMove() {
  if (!dictionaryLoaded) {
    setStatus('Dictionary not loaded yet. Please wait...');
    return;
  }

  const handStr = handInput.value.trim();
  if (!handStr) {
    setStatus('Please enter your hand tiles.');
    return;
  }

  const hand = parseHand(handStr);
  if (hand.length === 0) {
    setStatus('Invalid hand. Use letters A-Z and ? for blanks.');
    return;
  }

  setStatus('Finding best move...');
  currentMove = null;
  renderBoard();

  // Use setTimeout to allow UI to update
  setTimeout(() => {
    const dictionary = getDictionary();
    const moves = findAllMoves(dictionary, board, hand);

    if (moves.length === 0) {
      setStatus('No valid moves found.');
      resultElement.textContent = 'No moves available with current hand and board.';
      topMovesElement.innerHTML = '';
      return;
    }

    // Display best move
    currentMove = moves[0];
    displayMove(currentMove);

    // Display top 10 moves
    displayTopMoves(moves.slice(0, 10));

    setStatus(`Found ${moves.length} possible moves.`);
    renderBoard();
  }, 10);
}

// Display a move
function displayMove(move: Move) {
  const direction = move.direction === Direction.Horizontal ? 'horizontal' : 'vertical';
  const position = `Row ${move.startPosition.row + 1}, Col ${move.startPosition.col + 1}`;

  let html = `<strong>Best Move: ${move.mainWord}</strong><br>`;
  html += `Score: <strong>${move.score}</strong> points<br>`;
  html += `Position: ${position} (${direction})<br>`;
  html += `Tiles to place: ${move.tiles.map(t => t.tile.isBlank ? `(${t.tile.letter})` : t.tile.letter).join(', ')}`;

  if (move.crossWords.length > 0) {
    html += `<br>Cross words: ${move.crossWords.join(', ')}`;
  }

  resultElement.innerHTML = html;
}

// Display top moves
function displayTopMoves(moves: Move[]) {
  topMovesElement.innerHTML = '<h3>Top Moves</h3>';

  const list = document.createElement('ol');
  for (const move of moves) {
    const li = document.createElement('li');
    li.className = 'move-item';
    li.innerHTML = `<strong>${move.mainWord}</strong> - ${move.score} pts`;
    li.addEventListener('click', () => {
      currentMove = move;
      displayMove(move);
      renderBoard();
    });
    list.appendChild(li);
  }

  topMovesElement.appendChild(list);
}

// Clear the board
function clearBoard() {
  board = createEmptyBoard();
  selectedCell = null;
  currentMove = null;
  resultElement.textContent = '';
  topMovesElement.innerHTML = '';
  localStorage.removeItem(STORAGE_KEY);
  setStatus('Board cleared.');
  renderBoard();
}

// Apply suggested move to board
function applyMove() {
  if (!currentMove) return;

  for (const pt of currentMove.tiles) {
    setTile(board, pt.position, pt.tile);
  }

  saveBoard();
  currentMove = null;
  resultElement.textContent = 'Move applied to board.';
  topMovesElement.innerHTML = '';
  renderBoard();
}

// Set status message
function setStatus(message: string) {
  statusElement.textContent = message;
}

// Setup event listeners
function setupEventListeners() {
  document.addEventListener('keydown', handleKeyDown);
  findMoveBtn.addEventListener('click', findMove);
  clearBoardBtn.addEventListener('click', clearBoard);

  // Apply move button
  const applyMoveBtn = document.getElementById('apply-move-btn');
  if (applyMoveBtn) {
    applyMoveBtn.addEventListener('click', applyMove);
  }
}

// Start the app
init();
