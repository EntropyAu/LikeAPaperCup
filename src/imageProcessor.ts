import Tesseract from "tesseract.js";
import { BOARD_SIZE } from "./board";
import type { Tile } from "./types";

export interface ProcessingProgress {
  stage: "loading" | "detecting" | "extracting" | "recognizing" | "complete";
  progress: number; // 0-100
  message: string;
}

export type ProgressCallback = (progress: ProcessingProgress) => void;

interface GridBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  cellSize: number;
}

// Color detection thresholds for blue tiles
const BLUE_TILE_THRESHOLDS = {
  minBlue: 150, // Minimum blue channel
  maxRed: 150, // Maximum red channel for blue tiles
  maxGreen: 150, // Maximum green channel for blue tiles
  minSaturation: 0.3, // Minimum color saturation
};

/**
 * Check if a pixel is part of a blue tile
 */
function isBluePixel(r: number, g: number, b: number): boolean {
  // Blue tiles in the screenshot are a saturated blue (~#4A7BDB range)
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const saturation = max === 0 ? 0 : (max - min) / max;

  return (
    b > BLUE_TILE_THRESHOLDS.minBlue &&
    b > r * 1.2 && // Blue should be significantly higher than red
    b > g * 1.1 && // Blue should be higher than green
    saturation > BLUE_TILE_THRESHOLDS.minSaturation
  );
}

/**
 * Check if a pixel is part of a grid line (gray/black)
 */
function isGridLinePixel(r: number, g: number, b: number): boolean {
  // Grid lines are light gray
  const avg = (r + g + b) / 3;
  const variance = Math.abs(r - avg) + Math.abs(g - avg) + Math.abs(b - avg);
  return avg > 180 && avg < 240 && variance < 30;
}

/**
 * Detect the game board grid in the image
 */
function detectGrid(imageData: ImageData): GridBounds | null {
  const { data, width, height } = imageData;

  // Find blue tile regions to locate the board
  let minX = width,
    maxX = 0,
    minY = height,
    maxY = 0;
  let bluePixelCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      if (isBluePixel(r, g, b)) {
        bluePixelCount++;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }

  if (bluePixelCount < 1000) {
    // Not enough blue pixels found - try to find grid lines instead
    return detectGridByLines(imageData);
  }

  // Expand bounds to include empty cells around the blue tiles
  // The board is 15x15, so estimate cell size from blue region
  const blueWidth = maxX - minX;
  const blueHeight = maxY - minY;

  // Estimate cell size (assume blue region spans at least a few cells)
  const estimatedCellSize = Math.max(blueWidth, blueHeight) / 10; // rough estimate

  // Search for grid boundaries by looking for consistent grid lines
  const gridBounds = findGridBoundaries(imageData, minX, minY, maxX, maxY, estimatedCellSize);

  return gridBounds;
}

/**
 * Find grid boundaries by looking for regular grid line patterns
 */
function findGridBoundaries(
  imageData: ImageData,
  hintMinX: number,
  hintMinY: number,
  hintMaxX: number,
  hintMaxY: number,
  hintCellSize: number,
): GridBounds | null {
  const { data, width, height } = imageData;

  // Expand search area
  const searchPadding = hintCellSize * 5;
  const searchMinX = Math.max(0, hintMinX - searchPadding);
  const searchMaxX = Math.min(width, hintMaxX + searchPadding);
  const searchMinY = Math.max(0, hintMinY - searchPadding);
  const searchMaxY = Math.min(height, hintMaxY + searchPadding);

  // Look for vertical lines by scanning for columns with many grid-colored pixels
  const verticalLineCounts: number[] = [];
  for (let x = searchMinX; x < searchMaxX; x++) {
    let count = 0;
    for (let y = searchMinY; y < searchMaxY; y++) {
      const idx = (y * width + x) * 4;
      if (isGridLinePixel(data[idx], data[idx + 1], data[idx + 2])) {
        count++;
      }
    }
    verticalLineCounts.push(count);
  }

  // Find peaks in vertical line counts (grid lines)
  const threshold = (searchMaxY - searchMinY) * 0.3;
  const verticalLines: number[] = [];
  for (let i = 1; i < verticalLineCounts.length - 1; i++) {
    if (
      verticalLineCounts[i] > threshold &&
      verticalLineCounts[i] >= verticalLineCounts[i - 1] &&
      verticalLineCounts[i] >= verticalLineCounts[i + 1]
    ) {
      verticalLines.push(searchMinX + i);
    }
  }

  // Calculate cell size from vertical line spacing
  if (verticalLines.length >= 2) {
    const gaps: number[] = [];
    for (let i = 1; i < verticalLines.length; i++) {
      gaps.push(verticalLines[i] - verticalLines[i - 1]);
    }
    // Find most common gap (cell size)
    gaps.sort((a, b) => a - b);
    const medianGap = gaps[Math.floor(gaps.length / 2)];

    if (medianGap > 10) {
      // Use the detected cell size
      const cellSize = medianGap;

      // Find leftmost and rightmost consistent grid lines
      const consistentLines = verticalLines.filter((line, i) => {
        if (i === 0) return true;
        const gap = line - verticalLines[i - 1];
        return Math.abs(gap - cellSize) < cellSize * 0.2;
      });

      if (consistentLines.length >= BOARD_SIZE) {
        const gridX = consistentLines[0];
        const gridWidth = cellSize * BOARD_SIZE;

        // Find horizontal bounds similarly
        const gridY = findHorizontalGridStart(imageData, gridX, gridX + gridWidth, searchMinY, searchMaxY, cellSize);

        if (gridY !== null) {
          return {
            x: gridX,
            y: gridY,
            width: gridWidth,
            height: cellSize * BOARD_SIZE,
            cellSize,
          };
        }
      }
    }
  }

  // Fallback: estimate grid from blue tile bounds
  const cellSize = Math.max(hintCellSize, 20);
  const padding = cellSize * 2;

  return {
    x: Math.max(0, hintMinX - padding),
    y: Math.max(0, hintMinY - padding),
    width: cellSize * BOARD_SIZE,
    height: cellSize * BOARD_SIZE,
    cellSize,
  };
}

/**
 * Find where the grid starts vertically
 */
function findHorizontalGridStart(
  imageData: ImageData,
  minX: number,
  maxX: number,
  searchMinY: number,
  searchMaxY: number,
  cellSize: number,
): number | null {
  const { data, width } = imageData;

  // Look for horizontal lines
  const horizontalLineCounts: number[] = [];
  for (let y = searchMinY; y < searchMaxY; y++) {
    let count = 0;
    for (let x = minX; x < maxX; x++) {
      const idx = (y * width + x) * 4;
      if (isGridLinePixel(data[idx], data[idx + 1], data[idx + 2])) {
        count++;
      }
    }
    horizontalLineCounts.push(count);
  }

  const threshold = (maxX - minX) * 0.3;
  const horizontalLines: number[] = [];
  for (let i = 1; i < horizontalLineCounts.length - 1; i++) {
    if (horizontalLineCounts[i] > threshold) {
      horizontalLines.push(searchMinY + i);
    }
  }

  // Find first consistent line
  for (let i = 0; i < horizontalLines.length - 1; i++) {
    const gap = horizontalLines[i + 1] - horizontalLines[i];
    if (Math.abs(gap - cellSize) < cellSize * 0.2) {
      return horizontalLines[i];
    }
  }

  return searchMinY;
}

/**
 * Detect grid by looking for grid line patterns (fallback method)
 */
function detectGridByLines(imageData: ImageData): GridBounds | null {
  // This is a simpler fallback that looks for the grid pattern directly
  const { width, height } = imageData;

  // Assume board takes up middle portion of image
  const estimatedCellSize = Math.min(width, height) / 20;

  return findGridBoundaries(imageData, 0, 0, width, height, estimatedCellSize);
}

/**
 * Check if a cell contains a blue tile
 */
function cellHasTile(imageData: ImageData, gridBounds: GridBounds, row: number, col: number): boolean {
  const { data, width } = imageData;
  const { x, y, cellSize } = gridBounds;

  const cellX = x + col * cellSize;
  const cellY = y + row * cellSize;

  // Sample center region of cell
  const padding = cellSize * 0.2;
  let blueCount = 0;
  let totalCount = 0;

  for (let py = cellY + padding; py < cellY + cellSize - padding; py++) {
    for (let px = cellX + padding; px < cellX + cellSize - padding; px++) {
      const idx = (Math.floor(py) * width + Math.floor(px)) * 4;
      if (idx >= 0 && idx < data.length - 3) {
        totalCount++;
        if (isBluePixel(data[idx], data[idx + 1], data[idx + 2])) {
          blueCount++;
        }
      }
    }
  }

  return totalCount > 0 && blueCount / totalCount > 0.3;
}

/**
 * Extract a cell image for OCR
 */
function extractCellImage(
  canvas: HTMLCanvasElement,
  _ctx: CanvasRenderingContext2D,
  gridBounds: GridBounds,
  row: number,
  col: number,
): HTMLCanvasElement {
  const { x, y, cellSize } = gridBounds;

  const cellCanvas = document.createElement("canvas");
  const cellCtx = cellCanvas.getContext("2d")!;

  // Make cell image larger for better OCR
  const scale = 3;
  const padding = cellSize * 0.15;
  const innerSize = cellSize - padding * 2;

  cellCanvas.width = innerSize * scale;
  cellCanvas.height = innerSize * scale;

  // Draw cell with scaling
  cellCtx.drawImage(
    canvas,
    x + col * cellSize + padding,
    y + row * cellSize + padding,
    innerSize,
    innerSize,
    0,
    0,
    innerSize * scale,
    innerSize * scale,
  );

  // Preprocess for better OCR: increase contrast, convert to grayscale
  const imageData = cellCtx.getImageData(0, 0, cellCanvas.width, cellCanvas.height);
  const data = imageData.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    // Check if this is a white/light pixel (the letter)
    const brightness = (r + g + b) / 3;

    // High contrast: make letters black, background white
    if (brightness > 200) {
      // Light pixel (letter) -> black
      data[i] = data[i + 1] = data[i + 2] = 0;
    } else {
      // Dark pixel (background) -> white
      data[i] = data[i + 1] = data[i + 2] = 255;
    }
  }

  cellCtx.putImageData(imageData, 0, 0);

  return cellCanvas;
}

// Shared worker for better performance
let tesseractWorker: Tesseract.Worker | null = null;

async function getTesseractWorker(): Promise<Tesseract.Worker> {
  if (!tesseractWorker) {
    tesseractWorker = await Tesseract.createWorker("eng");
    await tesseractWorker.setParameters({
      tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      tessedit_pageseg_mode: Tesseract.PSM.SINGLE_CHAR,
    });
  }
  return tesseractWorker;
}

/**
 * Recognize a single letter using Tesseract
 */
async function recognizeLetter(cellCanvas: HTMLCanvasElement): Promise<string | null> {
  try {
    const worker = await getTesseractWorker();
    const result = await worker.recognize(cellCanvas);

    const text = result.data.text.trim().toUpperCase();

    // Return first valid letter found
    for (const char of text) {
      if (char >= "A" && char <= "Z") {
        return char;
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Process an uploaded image and extract the board state
 */
export async function processImage(file: File | Blob, onProgress?: ProgressCallback): Promise<(Tile | null)[][]> {
  const report = (stage: ProcessingProgress["stage"], progress: number, message: string) => {
    onProgress?.({ stage, progress, message });
  };

  report("loading", 0, "Loading image...");

  // Load image
  const img = await loadImage(file);

  report("detecting", 10, "Detecting game board...");

  // Create canvas and draw image
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  canvas.width = img.width;
  canvas.height = img.height;
  ctx.drawImage(img, 0, 0);

  // Get image data for analysis
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  // Detect grid
  const gridBounds = detectGrid(imageData);

  if (!gridBounds) {
    throw new Error("Could not detect game board in image. Make sure the board is visible.");
  }

  report("extracting", 20, "Extracting tiles...");

  // Initialize result board
  const result: (Tile | null)[][] = Array(BOARD_SIZE)
    .fill(null)
    .map(() => Array(BOARD_SIZE).fill(null));

  // Find cells with tiles
  const cellsWithTiles: Array<{ row: number; col: number; canvas: HTMLCanvasElement }> = [];

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (cellHasTile(imageData, gridBounds, row, col)) {
        const cellCanvas = extractCellImage(canvas, ctx, gridBounds, row, col);
        cellsWithTiles.push({ row, col, canvas: cellCanvas });
      }
    }
  }

  if (cellsWithTiles.length === 0) {
    report("complete", 100, "No tiles detected on board.");
    return result;
  }

  report("recognizing", 30, `Recognizing ${cellsWithTiles.length} tiles...`);

  // Process tiles in batches for progress reporting
  const batchSize = 5;
  for (let i = 0; i < cellsWithTiles.length; i += batchSize) {
    const batch = cellsWithTiles.slice(i, i + batchSize);

    await Promise.all(
      batch.map(async ({ row, col, canvas: cellCanvas }) => {
        const letter = await recognizeLetter(cellCanvas);
        if (letter) {
          result[row][col] = { letter, isBlank: false };
        }
      }),
    );

    const progress = 30 + ((i + batch.length) / cellsWithTiles.length) * 65;
    report(
      "recognizing",
      progress,
      `Recognized ${Math.min(i + batchSize, cellsWithTiles.length)}/${cellsWithTiles.length} tiles...`,
    );
  }

  report("complete", 100, "Board recognition complete!");

  return result;
}

/**
 * Load an image file into an HTMLImageElement
 */
function loadImage(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load image"));
    };

    img.src = url;
  });
}
