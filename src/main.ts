import "./style.css";
import { BOARD_SIZE, createEmptyBoard, setTile } from "./board";
import { getDictionary } from "./dictionary";
import { type ProcessingProgress, processImage } from "./imageProcessor";
import { getLetterValue, TILE_COUNTS } from "./scoring";
import { findAllMoves } from "./solver";
import { applyStrategicScoring, generateSwapMove, getDefaultWeights, trackTiles } from "./strategy";
import type { BoardState, Move, Position, SavedGame, StrategyWeights, Tile } from "./types";
import { BonusType, Direction } from "./types";

// Local storage keys
const STORAGE_KEY = "scrabble-board-state";
const HAND_STORAGE_KEY = "scrabble-hand";
const STRATEGY_STORAGE_KEY = "scrabble-strategy-weights";
const GAMES_STORAGE_KEY = "scrabble-saved-games";
const CURRENT_GAME_KEY = "scrabble-current-game-id";

// Global state
let board: BoardState = createEmptyBoard();
let selectedCell: Position | null = null;
let currentMove: Move | null = null;
let dictionaryLoaded = false;
let strategyWeights: StrategyWeights = getDefaultWeights();
let currentGameId: string | null = null;
let savedGames: SavedGame[] = [];

// Save board state to current game
function saveBoard() {
  saveCurrentGame();
}

// Save hand to current game
function saveHand() {
  saveCurrentGame();
}

// Save strategy weights to local storage
function saveStrategyWeights() {
  try {
    localStorage.setItem(STRATEGY_STORAGE_KEY, JSON.stringify(strategyWeights));
  } catch (e) {
    console.error("Failed to save strategy weights:", e);
  }
}

// Load strategy weights from local storage
function loadStrategyWeights() {
  try {
    const data = localStorage.getItem(STRATEGY_STORAGE_KEY);
    if (data) {
      const saved = JSON.parse(data);
      strategyWeights = { ...getDefaultWeights(), ...saved };
    }
  } catch (e) {
    console.error("Failed to load strategy weights:", e);
  }
}

// Generate unique ID for games
function generateGameId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// Extract words from board to create game name
function extractWordsFromBoard(): string[] {
  const words: string[] = [];

  // Find horizontal words
  for (let row = 0; row < BOARD_SIZE; row++) {
    let word = "";
    for (let col = 0; col < BOARD_SIZE; col++) {
      const tile = board.cells[row][col].tile;
      if (tile) {
        word += tile.letter;
      } else {
        if (word.length >= 2) words.push(word);
        word = "";
      }
    }
    if (word.length >= 2) words.push(word);
  }

  // Find vertical words
  for (let col = 0; col < BOARD_SIZE; col++) {
    let word = "";
    for (let row = 0; row < BOARD_SIZE; row++) {
      const tile = board.cells[row][col].tile;
      if (tile) {
        word += tile.letter;
      } else {
        if (word.length >= 2) words.push(word);
        word = "";
      }
    }
    if (word.length >= 2) words.push(word);
  }

  // Remove duplicates and sort by length (longest first)
  return [...new Set(words)].sort((a, b) => b.length - a.length);
}

// Create display name from board words
function createGameDisplayName(): string {
  const words = extractWordsFromBoard();
  if (words.length === 0) return "Empty Game";
  // Take top 3 longest words
  return words.slice(0, 3).join(", ");
}

// Load all saved games from local storage
function loadSavedGames() {
  try {
    const data = localStorage.getItem(GAMES_STORAGE_KEY);
    if (data) {
      savedGames = JSON.parse(data);
    }
    const currentId = localStorage.getItem(CURRENT_GAME_KEY);
    if (currentId) {
      currentGameId = currentId;
    }
  } catch (e) {
    console.error("Failed to load saved games:", e);
    savedGames = [];
  }
}

// Save all games to local storage
function saveSavedGames() {
  try {
    localStorage.setItem(GAMES_STORAGE_KEY, JSON.stringify(savedGames));
    if (currentGameId) {
      localStorage.setItem(CURRENT_GAME_KEY, currentGameId);
    } else {
      localStorage.removeItem(CURRENT_GAME_KEY);
    }
  } catch (e) {
    console.error("Failed to save games:", e);
  }
}

// Save current game state
function saveCurrentGame() {
  if (!currentGameId) return;

  const game = savedGames.find((g) => g.id === currentGameId);
  if (game) {
    game.board = board.cells.map((row) => row.map((cell) => cell.tile));
    game.hand = handInput.value;
    game.name = createGameDisplayName();
    game.updatedAt = Date.now();
    saveSavedGames();
    renderGameSelector();
  }
}

// Create a new game
function createNewGame(): string {
  const newGame: SavedGame = {
    id: generateGameId(),
    name: "New Game",
    board: Array(BOARD_SIZE)
      .fill(null)
      .map(() => Array(BOARD_SIZE).fill(null)),
    hand: "",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  savedGames.push(newGame);
  saveSavedGames();
  return newGame.id;
}

// Load a specific game
function loadGame(gameId: string) {
  const game = savedGames.find((g) => g.id === gameId);
  if (!game) return;

  // Reset board
  board = createEmptyBoard();

  // Load tiles
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const tile = game.board[row]?.[col];
      if (tile) {
        setTile(board, { row, col }, tile);
      }
    }
  }

  // Load hand
  handInput.value = game.hand || "";

  // Update current game ID
  currentGameId = gameId;
  saveSavedGames();

  // Clear move state
  selectedCell = null;
  currentMove = null;
  resultElement.textContent = "";
  topMovesElement.innerHTML = "";

  renderBoard();
  renderGameSelector();
}

// Delete a game
function deleteGame(gameId: string) {
  savedGames = savedGames.filter((g) => g.id !== gameId);

  // If we deleted the current game, switch to another or create new
  if (currentGameId === gameId) {
    if (savedGames.length > 0) {
      loadGame(savedGames[0].id);
    } else {
      const newId = createNewGame();
      loadGame(newId);
    }
  }

  saveSavedGames();
  renderGameSelector();
}

// Render the game selector dropdown
function renderGameSelector() {
  const selector = document.getElementById("game-selector") as HTMLSelectElement;
  if (!selector) return;

  selector.innerHTML = "";

  for (const game of savedGames) {
    const option = document.createElement("option");
    option.value = game.id;
    option.textContent = game.name || "Unnamed Game";
    option.selected = game.id === currentGameId;
    selector.appendChild(option);
  }
}

// DOM Elements
const boardElement = document.getElementById("board")!;
const handInput = document.getElementById("hand-input") as HTMLInputElement;
const findMoveBtn = document.getElementById("find-move-btn")!;
const clearBoardBtn = document.getElementById("clear-board-btn")!;
const resultElement = document.getElementById("result")!;
const statusElement = document.getElementById("status")!;
const topMovesElement = document.getElementById("top-moves")!;

// Initialize the application
async function init() {
  loadStrategyWeights();
  loadSavedGames();

  // Migrate existing board/hand to new game system if needed
  if (savedGames.length === 0) {
    // Check for legacy data
    const legacyBoard = localStorage.getItem(STORAGE_KEY);
    const legacyHand = localStorage.getItem(HAND_STORAGE_KEY);

    const newId = createNewGame();
    currentGameId = newId;

    if (legacyBoard) {
      // Migrate legacy board
      try {
        const tiles: (Tile | null)[][] = JSON.parse(legacyBoard);
        const game = savedGames.find((g) => g.id === newId);
        if (game && Array.isArray(tiles)) {
          game.board = tiles;
          game.hand = legacyHand || "";
        }
      } catch (e) {
        console.error("Failed to migrate legacy board:", e);
      }
    }

    saveSavedGames();
  }

  // If no current game, use the first saved game
  if (!currentGameId && savedGames.length > 0) {
    currentGameId = savedGames[0].id;
  }

  // If still no game, create one
  if (!currentGameId) {
    currentGameId = createNewGame();
  }

  // Load the current game
  loadGame(currentGameId);

  setupEventListeners();
  setupStrategySliders();
  setupGameSelector();
  await loadDictionary();
}

// Load the dictionary
async function loadDictionary() {
  setStatus("Loading dictionary...");
  try {
    const dictionary = getDictionary();
    await dictionary.load(import.meta.env.BASE_URL + "twl.txt");
    dictionaryLoaded = true;
    setStatus("Dictionary loaded. Ready to find moves!");
    findMoveBtn.removeAttribute("disabled");
  } catch (error) {
    setStatus("Error loading dictionary. Please refresh the page.");
    console.error(error);
  }
}

// Render the board
function renderBoard() {
  boardElement.innerHTML = "";

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const cell = board.cells[row][col];
      const cellElement = document.createElement("div");
      cellElement.className = "cell";
      cellElement.dataset.row = row.toString();
      cellElement.dataset.col = col.toString();

      // Add bonus class
      if (!cell.tile) {
        cellElement.classList.add(`bonus-${cell.bonus.toLowerCase()}`);

        // Add bonus label
        if (cell.bonus !== BonusType.None) {
          const label = cell.bonus === BonusType.Center ? "★" : cell.bonus;
          cellElement.dataset.bonus = label;
        }
      }

      // Add tile if present
      if (cell.tile) {
        cellElement.classList.add("has-tile");
        if (cell.tile.isBlank) {
          cellElement.classList.add("blank-tile");
        }

        const letterSpan = document.createElement("span");
        letterSpan.className = "letter";
        letterSpan.textContent = cell.tile.letter;

        const valueSpan = document.createElement("span");
        valueSpan.className = "value";
        valueSpan.textContent = cell.tile.isBlank ? "0" : getLetterValue(cell.tile.letter).toString();

        cellElement.appendChild(letterSpan);
        cellElement.appendChild(valueSpan);
      }

      // Highlight selected cell
      if (selectedCell && selectedCell.row === row && selectedCell.col === col) {
        cellElement.classList.add("selected");
      }

      // Highlight suggested move
      if (currentMove) {
        const isPartOfMove = currentMove.tiles.some((pt) => pt.position.row === row && pt.position.col === col);
        if (isPartOfMove) {
          cellElement.classList.add("suggested");
        }
      }

      cellElement.addEventListener("click", () => handleCellClick(row, col));
      boardElement.appendChild(cellElement);
    }
  }

  // Update tile tracking whenever board renders
  renderTileTracking();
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
  if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") {
    return;
  }

  // Ignore if no cell is selected
  if (!selectedCell) return;

  // Ignore modifier key combinations (except for letters)
  if (event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }

  const key = event.key.toUpperCase();

  if (key === "BACKSPACE" || key === "DELETE") {
    event.preventDefault();
    setTile(board, selectedCell, null);
    saveBoard();
    renderBoard();
  } else if (key.length === 1 && key >= "A" && key <= "Z") {
    event.preventDefault();
    // All tiles placed on board are regular tiles (not blanks)
    setTile(board, selectedCell, { letter: key, isBlank: false });
    saveBoard();

    // Move selection to next cell (move right, or down if at right edge)
    if (selectedCell.col < BOARD_SIZE - 1) {
      selectedCell.col++;
    } else if (selectedCell.row < BOARD_SIZE - 1) {
      selectedCell.row++;
    }
    renderBoard();
  } else if (key === "ARROWUP" && selectedCell.row > 0) {
    event.preventDefault();
    selectedCell.row--;
    renderBoard();
  } else if (key === "ARROWDOWN" && selectedCell.row < BOARD_SIZE - 1) {
    event.preventDefault();
    selectedCell.row++;
    renderBoard();
  } else if (key === "ARROWLEFT" && selectedCell.col > 0) {
    event.preventDefault();
    selectedCell.col--;
    renderBoard();
  } else if (key === "ARROWRIGHT" && selectedCell.col < BOARD_SIZE - 1) {
    event.preventDefault();
    selectedCell.col++;
    renderBoard();
  }
}

// Parse hand input
function parseHand(input: string): Tile[] {
  const tiles: Tile[] = [];
  for (const char of input.toUpperCase()) {
    if (char === "?") {
      tiles.push({ letter: "", isBlank: true });
    } else if (char >= "A" && char <= "Z") {
      tiles.push({ letter: char, isBlank: false });
    }
  }
  return tiles;
}

// Find the best move
function findMove() {
  if (!dictionaryLoaded) {
    setStatus("Dictionary not loaded yet. Please wait...");
    return;
  }

  const handStr = handInput.value.trim();
  if (!handStr) {
    setStatus("Please enter your hand tiles.");
    return;
  }

  const hand = parseHand(handStr);
  if (hand.length === 0) {
    setStatus("Invalid hand. Use letters A-Z and ? for blanks.");
    return;
  }

  setStatus("Finding best move...");
  currentMove = null;
  renderBoard();

  // Use setTimeout to allow UI to update
  setTimeout(() => {
    const dictionary = getDictionary();
    const moves = findAllMoves(dictionary, board, hand);

    // Apply strategic scoring and re-sort moves
    if (moves.length > 0) {
      applyStrategicScoring(moves, hand, board, strategyWeights);
    }

    // Check if we should suggest a swap
    const bestPlayScore = moves.length > 0 ? (moves[0].strategicScore ?? moves[0].score) : 0;
    const swapMove = generateSwapMove(hand, board, bestPlayScore);

    if (swapMove) {
      // Insert swap move in correct position based on strategic score
      const insertIdx = moves.findIndex((m) => (m.strategicScore ?? m.score) < (swapMove.strategicScore ?? 0));
      if (insertIdx === -1) {
        moves.push(swapMove);
      } else {
        moves.splice(insertIdx, 0, swapMove);
      }
    }

    if (moves.length === 0) {
      setStatus("No valid moves found.");
      resultElement.textContent = "No moves available with current hand and board.";
      topMovesElement.innerHTML = "";
      return;
    }

    // Display best move
    currentMove = moves[0];
    displayMove(currentMove);

    // Display top 10 moves
    displayTopMoves(moves.slice(0, 10));

    const playCount = moves.filter((m) => m.moveType === "play").length;
    const hasSwap = moves.some((m) => m.moveType === "swap");
    setStatus(`Found ${playCount} possible moves${hasSwap ? " + swap option" : ""}.`);
    renderBoard();
  }, 10);
}

// Generate a mini-board preview showing the move in context
function generateMovePreview(move: Move): string {
  // Find bounds of the move (including cross-words)
  const placedPositions = new Set(move.tiles.map((t) => `${t.position.row},${t.position.col}`));

  // Calculate the extent of all tiles involved (main word + cross words)
  let minRow = move.startPosition.row;
  let maxRow = move.startPosition.row;
  let minCol = move.startPosition.col;
  let maxCol = move.startPosition.col;

  // Extend bounds based on main word direction
  const dRow = move.direction === Direction.Vertical ? 1 : 0;
  const dCol = move.direction === Direction.Horizontal ? 1 : 0;

  // Find main word extent
  let pos = { ...move.startPosition };
  while (pos.row >= 0 && pos.row < BOARD_SIZE && pos.col >= 0 && pos.col < BOARD_SIZE) {
    const existingTile = board.cells[pos.row][pos.col].tile;
    const isPlaced = placedPositions.has(`${pos.row},${pos.col}`);
    if (!existingTile && !isPlaced) break;

    minRow = Math.min(minRow, pos.row);
    maxRow = Math.max(maxRow, pos.row);
    minCol = Math.min(minCol, pos.col);
    maxCol = Math.max(maxCol, pos.col);

    pos = { row: pos.row + dRow, col: pos.col + dCol };
  }

  // Extend bounds for cross-words (perpendicular to main direction)
  const crossDRow = move.direction === Direction.Horizontal ? 1 : 0;
  const crossDCol = move.direction === Direction.Vertical ? 1 : 0;

  for (const pt of move.tiles) {
    // Check both directions perpendicular to main word
    for (const sign of [-1, 1]) {
      let checkPos = {
        row: pt.position.row + sign * crossDRow,
        col: pt.position.col + sign * crossDCol,
      };
      while (
        checkPos.row >= 0 &&
        checkPos.row < BOARD_SIZE &&
        checkPos.col >= 0 &&
        checkPos.col < BOARD_SIZE &&
        board.cells[checkPos.row][checkPos.col].tile
      ) {
        minRow = Math.min(minRow, checkPos.row);
        maxRow = Math.max(maxRow, checkPos.row);
        minCol = Math.min(minCol, checkPos.col);
        maxCol = Math.max(maxCol, checkPos.col);
        checkPos = {
          row: checkPos.row + sign * crossDRow,
          col: checkPos.col + sign * crossDCol,
        };
      }
    }
  }

  // Add 1 cell padding around the move area, but clamp to board bounds
  minRow = Math.max(0, minRow - 1);
  maxRow = Math.min(BOARD_SIZE - 1, maxRow + 1);
  minCol = Math.max(0, minCol - 1);
  maxCol = Math.min(BOARD_SIZE - 1, maxCol + 1);

  // Build the preview grid
  const cols = maxCol - minCol + 1;
  let html = `<div class="move-preview" style="grid-template-columns: repeat(${cols}, 1fr);">`;

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const cell = board.cells[row][col];
      const placedTile = move.tiles.find((t) => t.position.row === row && t.position.col === col);

      let cellClass = "preview-cell";
      let content = "";

      if (placedTile) {
        // This is a tile being placed
        cellClass += " preview-placed";
        if (placedTile.tile.isBlank) {
          cellClass += " preview-blank";
        }
        content = placedTile.tile.letter;
      } else if (cell.tile) {
        // Existing tile on board
        cellClass += " preview-existing";
        if (cell.tile.isBlank) {
          cellClass += " preview-blank";
        }
        content = cell.tile.letter;
      } else {
        // Empty cell - show bonus if any
        const bonus = cell.bonus.toLowerCase();
        if (bonus !== "none" && bonus !== "center") {
          cellClass += ` preview-bonus-${bonus}`;
          content = cell.bonus === BonusType.Center ? "" : cell.bonus;
        }
      }

      html += `<div class="${cellClass}">${content}</div>`;
    }
  }

  html += "</div>";
  return html;
}

// Display a move
function displayMove(move: Move) {
  let html: string;

  if (move.moveType === "swap") {
    // Display swap move
    const tilesToSwap = move.tilesToSwap || [];
    const tileLetters = tilesToSwap.map((t) => t.letter).join(", ");

    html = "<strong>Recommendation: Swap Tiles</strong><br>";
    html += `Swap: <strong>${tileLetters}</strong> (${tilesToSwap.length} tiles)<br>`;
    html += `Strategic value: ${Math.round(move.strategicScore ?? 0)} pts<br>`;

    if (move.crossWords.length > 0) {
      html += `<br>Rack issues: ${move.crossWords.join(", ")}`;
    }

    html += "<br><br><em>Exchange these tiles in your game, then update your hand.</em>";
  } else {
    // Display word play move
    const direction = move.direction === Direction.Horizontal ? "horizontal" : "vertical";
    const position = `Row ${move.startPosition.row + 1}, Col ${move.startPosition.col + 1}`;

    html = `<strong>Best Move: ${move.mainWord}</strong><br>`;

    // Show strategic score with raw score if different
    const strategicScore = move.strategicScore ?? move.score;
    if (strategicScore !== move.score) {
      html += `Score: <strong>${Math.round(strategicScore)}</strong> pts (raw: ${move.score})<br>`;
    } else {
      html += `Score: <strong>${move.score}</strong> points<br>`;
    }

    html += `Position: ${position} (${direction})<br>`;
    html += `Tiles to place: ${move.tiles.map((t) => (t.tile.isBlank ? `(${t.tile.letter})` : t.tile.letter)).join(", ")}`;

    if (move.crossWords.length > 0) {
      html += `<br>Cross words: ${move.crossWords.join(", ")}`;
    }

    // Add mini-board preview
    html += generateMovePreview(move);
  }

  resultElement.innerHTML = html;
}

// Display top moves as card grid
function displayTopMoves(moves: Move[]) {
  topMovesElement.innerHTML = "<h3>Top Moves</h3>";

  const grid = document.createElement("div");
  grid.className = "move-cards";

  moves.forEach((move, index) => {
    const card = document.createElement("div");
    card.className = "move-card";
    if (index === 0) card.classList.add("selected");

    if (move.moveType === "swap") {
      // Swap move card
      card.classList.add("swap-card");

      const tilesToSwap = move.tilesToSwap || [];
      const tileLetters = tilesToSwap.map((t) => t.letter).join(", ");

      const headerHtml = `
        <div class="move-card-header">
          <div class="move-card-word">SWAP</div>
          <div class="move-card-score">${Math.round(move.strategicScore ?? 0)} pts</div>
          <div class="move-card-crosswords">${tileLetters}</div>
        </div>
      `;

      const issuesHtml =
        move.crossWords.length > 0 ? `<div class="swap-issues">${move.crossWords.join(", ")}</div>` : "";

      card.innerHTML = headerHtml + issuesHtml;
    } else {
      // Word play card
      const strategicScore = move.strategicScore ?? move.score;
      let scoreHtml: string;
      if (strategicScore !== move.score) {
        scoreHtml = `${Math.round(strategicScore)} pts <span style="opacity:0.6">(${move.score})</span>`;
      } else {
        scoreHtml = `${move.score} pts`;
      }

      let headerHtml = `
        <div class="move-card-header">
          <div class="move-card-word">${move.mainWord}</div>
          <div class="move-card-score">${scoreHtml}</div>
      `;

      if (move.crossWords.length > 0) {
        headerHtml += `<div class="move-card-crosswords">+ ${move.crossWords.join(", ")}</div>`;
      }
      headerHtml += "</div>";

      const preview = generateMovePreview(move);
      card.innerHTML = headerHtml + preview;
    }

    card.addEventListener("click", () => {
      // Update selected state
      grid.querySelectorAll(".move-card").forEach((c) => c.classList.remove("selected"));
      card.classList.add("selected");

      currentMove = move;
      displayMove(move);
      renderBoard();
    });

    grid.appendChild(card);
  });

  topMovesElement.appendChild(grid);
}

// Clear the board (for current game)
function clearBoard() {
  board = createEmptyBoard();
  selectedCell = null;
  currentMove = null;
  resultElement.textContent = "";
  topMovesElement.innerHTML = "";
  handInput.value = "";
  saveCurrentGame();
  setStatus("Board cleared.");
  renderBoard();
}

// Apply suggested move to board
function applyMove() {
  if (!currentMove) return;

  if (currentMove.moveType === "swap") {
    // Can't apply swap to board - just inform the user
    setStatus("Swap these tiles in your game, then update your hand here.");
    return;
  }

  for (const pt of currentMove.tiles) {
    setTile(board, pt.position, pt.tile);
  }

  saveBoard();
  currentMove = null;
  resultElement.textContent = "Move applied to board.";
  topMovesElement.innerHTML = "";
  renderBoard();
}

// Set status message
function setStatus(message: string) {
  statusElement.textContent = message;
}

// Render tile tracking UI
function renderTileTracking() {
  const hand = parseHand(handInput.value);
  const tracking = trackTiles(board, hand);

  // Update summary counts
  const playedCount = Object.values(tracking.played).reduce((sum, n) => sum + n, 0);
  const inHandCount = Object.values(tracking.inHand).reduce((sum, n) => sum + n, 0);

  const tilesPlayedEl = document.getElementById("tiles-played");
  const tilesInHandEl = document.getElementById("tiles-in-hand");
  const tilesUnseenEl = document.getElementById("tiles-unseen");

  if (tilesPlayedEl) tilesPlayedEl.textContent = String(playedCount);
  if (tilesInHandEl) tilesInHandEl.textContent = String(inHandCount);
  if (tilesUnseenEl) tilesUnseenEl.textContent = String(tracking.totalUnseen);

  // Render tile grid
  const tileGrid = document.getElementById("tile-grid");
  if (!tileGrid) return;

  const highValueLetters = ["Q", "Z", "X", "J", "K"];
  const letters = [
    "A",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
    "H",
    "I",
    "J",
    "K",
    "L",
    "M",
    "N",
    "O",
    "P",
    "Q",
    "R",
    "S",
    "T",
    "U",
    "V",
    "W",
    "X",
    "Y",
    "Z",
    "BLANK",
  ];

  let html = "";
  for (const letter of letters) {
    const total = TILE_COUNTS[letter] || 0;
    const played = tracking.played[letter] || 0;
    const inHand = tracking.inHand[letter] || 0;
    const unseen = Math.max(0, tracking.unseen[letter] || 0);

    const isAllPlayed = unseen === 0 && inHand === 0;
    const isInHand = inHand > 0;
    const isHighValue = highValueLetters.includes(letter);

    let classes = "tile-count";
    if (isAllPlayed) classes += " all-played";
    if (isInHand) classes += " in-hand";
    if (isHighValue && !isAllPlayed) classes += " high-value";

    const displayLetter = letter === "BLANK" ? "?" : letter;

    html += `
      <div class="${classes}" title="${letter}: ${total} total, ${played} played, ${inHand} in hand, ${unseen} unseen">
        <span class="tile-count-letter">${displayLetter}</span>
        <span class="tile-count-numbers">
          <span class="tile-count-played">${played}</span>/<span class="tile-count-unseen">${unseen}</span>
        </span>
      </div>
    `;
  }

  tileGrid.innerHTML = html;
}

// Setup event listeners
function setupEventListeners() {
  document.addEventListener("keydown", handleKeyDown);
  findMoveBtn.addEventListener("click", findMove);
  clearBoardBtn.addEventListener("click", clearBoard);

  // Save hand on input change and update tile tracking
  handInput.addEventListener("input", () => {
    saveHand();
    renderTileTracking();
  });

  // Apply move button
  const applyMoveBtn = document.getElementById("apply-move-btn");
  if (applyMoveBtn) {
    applyMoveBtn.addEventListener("click", applyMove);
  }

  // Image upload
  setupImageUpload();
}

// Setup image upload functionality
function setupImageUpload() {
  const dropZone = document.getElementById("drop-zone");
  const imageInput = document.getElementById("image-input") as HTMLInputElement;
  const uploadProgress = document.getElementById("upload-progress");
  const progressFill = uploadProgress?.querySelector(".progress-fill") as HTMLElement;
  const progressText = uploadProgress?.querySelector(".progress-text") as HTMLElement;

  if (!dropZone || !imageInput || !uploadProgress) {
    console.warn("Image upload elements not found");
    return;
  }

  // Click to upload
  dropZone.addEventListener("click", () => {
    imageInput.click();
  });

  // File input change
  imageInput.addEventListener("change", () => {
    const file = imageInput.files?.[0];
    if (file) {
      handleImageUpload(file);
    }
    imageInput.value = ""; // Reset so same file can be uploaded again
  });

  // Drag and drop
  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("drag-over");
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");

    const file = e.dataTransfer?.files[0];
    if (file && file.type.startsWith("image/")) {
      handleImageUpload(file);
    }
  });

  // Handle image upload
  async function handleImageUpload(file: File) {
    if (!dropZone || !uploadProgress) return;

    const dropZoneText = dropZone.querySelector(".drop-zone-text") as HTMLElement | null;

    // Show progress UI
    if (dropZoneText) dropZoneText.hidden = true;
    uploadProgress.hidden = false;

    const updateProgress = (progress: ProcessingProgress) => {
      if (progressFill) {
        progressFill.style.width = `${progress.progress}%`;
      }
      if (progressText) {
        progressText.textContent = progress.message;
      }
    };

    try {
      updateProgress({ stage: "loading", progress: 0, message: "Loading image..." });

      const tiles = await processImage(file, updateProgress);

      // Apply tiles to board
      board = createEmptyBoard();
      for (let row = 0; row < BOARD_SIZE; row++) {
        for (let col = 0; col < BOARD_SIZE; col++) {
          const tile = tiles[row][col];
          if (tile) {
            setTile(board, { row, col }, tile);
          }
        }
      }

      // Save and render
      saveBoard();
      renderBoard();

      // Count recognized tiles
      const tileCount = tiles.flat().filter((t) => t !== null).length;
      setStatus(`Imported ${tileCount} tiles from image.`);

      // Clear move state
      currentMove = null;
      resultElement.textContent = "";
      topMovesElement.innerHTML = "";
    } catch (error) {
      console.error("Image processing error:", error);
      setStatus(`Error: ${error instanceof Error ? error.message : "Failed to process image"}`);
    } finally {
      // Reset UI
      if (uploadProgress) uploadProgress.hidden = true;
      if (dropZoneText) dropZoneText.hidden = false;
      if (progressFill) progressFill.style.width = "0%";
    }
  }
}

// Setup strategy sliders
function setupStrategySliders() {
  const blankSlider = document.getElementById("blank-slider") as HTMLInputElement;
  const quSlider = document.getElementById("qu-slider") as HTMLInputElement;
  const bonusSlider = document.getElementById("bonus-slider") as HTMLInputElement;
  const hotspotSlider = document.getElementById("hotspot-slider") as HTMLInputElement;
  const vowelSlider = document.getElementById("vowel-slider") as HTMLInputElement;
  const stileSlider = document.getElementById("stile-slider") as HTMLInputElement;
  const endgameSlider = document.getElementById("endgame-slider") as HTMLInputElement;

  const blankValue = document.getElementById("blank-value");
  const quValue = document.getElementById("qu-value");
  const bonusValue = document.getElementById("bonus-value");
  const hotspotValue = document.getElementById("hotspot-value");
  const vowelValue = document.getElementById("vowel-value");
  const stileValue = document.getElementById("stile-value");
  const endgameValue = document.getElementById("endgame-value");

  if (!blankSlider || !quSlider || !bonusSlider || !hotspotSlider) {
    console.warn("Strategy sliders not found in DOM");
    return;
  }

  // Set initial values from loaded weights
  blankSlider.value = String(strategyWeights.blankPenalty);
  quSlider.value = String(strategyWeights.quSeparationPenalty);
  bonusSlider.value = String(strategyWeights.bonusProtectionMultiplier * 10);
  hotspotSlider.value = String(strategyWeights.hotspotPenaltyMultiplier * 10);
  if (vowelSlider) vowelSlider.value = String(strategyWeights.vowelBalancePenalty || 0);
  if (stileSlider) stileSlider.value = String(strategyWeights.sTileValue || 0);
  if (endgameSlider) endgameSlider.value = String(strategyWeights.endgameAggression || 0);

  if (blankValue) blankValue.textContent = String(strategyWeights.blankPenalty);
  if (quValue) quValue.textContent = String(strategyWeights.quSeparationPenalty);
  if (bonusValue) bonusValue.textContent = strategyWeights.bonusProtectionMultiplier.toFixed(1);
  if (hotspotValue) hotspotValue.textContent = strategyWeights.hotspotPenaltyMultiplier.toFixed(1);
  if (vowelValue) vowelValue.textContent = String(strategyWeights.vowelBalancePenalty || 0);
  if (stileValue) stileValue.textContent = String(strategyWeights.sTileValue || 0);
  if (endgameValue) endgameValue.textContent = String(strategyWeights.endgameAggression || 0);

  // Add event listeners
  blankSlider.addEventListener("input", () => {
    strategyWeights.blankPenalty = Number(blankSlider.value);
    if (blankValue) blankValue.textContent = blankSlider.value;
    saveStrategyWeights();
  });

  quSlider.addEventListener("input", () => {
    strategyWeights.quSeparationPenalty = Number(quSlider.value);
    if (quValue) quValue.textContent = quSlider.value;
    saveStrategyWeights();
  });

  bonusSlider.addEventListener("input", () => {
    strategyWeights.bonusProtectionMultiplier = Number(bonusSlider.value) / 10;
    if (bonusValue) bonusValue.textContent = (Number(bonusSlider.value) / 10).toFixed(1);
    saveStrategyWeights();
  });

  hotspotSlider.addEventListener("input", () => {
    strategyWeights.hotspotPenaltyMultiplier = Number(hotspotSlider.value) / 10;
    if (hotspotValue) hotspotValue.textContent = (Number(hotspotSlider.value) / 10).toFixed(1);
    saveStrategyWeights();
  });

  if (vowelSlider) {
    vowelSlider.addEventListener("input", () => {
      strategyWeights.vowelBalancePenalty = Number(vowelSlider.value);
      if (vowelValue) vowelValue.textContent = vowelSlider.value;
      saveStrategyWeights();
    });
  }

  if (stileSlider) {
    stileSlider.addEventListener("input", () => {
      strategyWeights.sTileValue = Number(stileSlider.value);
      if (stileValue) stileValue.textContent = stileSlider.value;
      saveStrategyWeights();
    });
  }

  if (endgameSlider) {
    endgameSlider.addEventListener("input", () => {
      strategyWeights.endgameAggression = Number(endgameSlider.value);
      if (endgameValue) endgameValue.textContent = endgameSlider.value;
      saveStrategyWeights();
    });
  }
}

// Setup game selector
function setupGameSelector() {
  const selector = document.getElementById("game-selector") as HTMLSelectElement;
  const newGameBtn = document.getElementById("new-game-btn");
  const deleteGameBtn = document.getElementById("delete-game-btn");

  if (!selector) {
    console.warn("Game selector not found in DOM");
    return;
  }

  renderGameSelector();

  // Switch game on selection change
  selector.addEventListener("change", () => {
    const gameId = selector.value;
    if (gameId && gameId !== currentGameId) {
      loadGame(gameId);
    }
  });

  // New game button
  if (newGameBtn) {
    newGameBtn.addEventListener("click", () => {
      const newId = createNewGame();
      loadGame(newId);
      setStatus("New game created.");
    });
  }

  // Delete game button
  if (deleteGameBtn) {
    deleteGameBtn.addEventListener("click", () => {
      if (!currentGameId) return;

      const game = savedGames.find((g) => g.id === currentGameId);
      const gameName = game?.name || "this game";

      if (confirm(`Delete "${gameName}"?`)) {
        deleteGame(currentGameId);
        setStatus("Game deleted.");
      }
    });
  }
}

// Start the app
init();
