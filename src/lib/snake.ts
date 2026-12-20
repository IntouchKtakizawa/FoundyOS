export const SNAKE_GRID = 20;
export const SNAKE_START_LENGTH = 4;

export type Direction = 'up' | 'down' | 'left' | 'right';
export type SnakeStatus = 'idle' | 'running' | 'paused' | 'over';

export interface Point {
  x: number;
  y: number;
}

export interface SnakeGameState {
  grid: number;
  snake: Point[];
  food: Point | null;
  direction: Direction;
  pendingDirection: Direction;
  score: number;
  status: SnakeStatus;
  won: boolean;
}

const VECTORS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

export function isOpposite(a: Direction, b: Direction): boolean {
  return (
    (a === 'up' && b === 'down') ||
    (a === 'down' && b === 'up') ||
    (a === 'left' && b === 'right') ||
    (a === 'right' && b === 'left')
  );
}

export function spawnFood(snake: Point[], random: () => number, grid: number): Point | null {
  const occupied = new Set(snake.map((segment) => `${segment.x},${segment.y}`));
  const free: Point[] = [];
  for (let y = 0; y < grid; y += 1) {
    for (let x = 0; x < grid; x += 1) {
      if (!occupied.has(`${x},${y}`)) free.push({ x, y });
    }
  }
  if (free.length === 0) return null;
  const raw = Math.min(0.999999, Math.max(0, random()));
  return free[Math.floor(raw * free.length)];
}

export function createSnakeGame(random: () => number = Math.random, grid = SNAKE_GRID): SnakeGameState {
  const safeGrid = Math.max(SNAKE_START_LENGTH + 2, Math.floor(grid));
  const centerX = Math.floor(safeGrid / 2);
  const centerY = Math.floor(safeGrid / 2);
  const snake: Point[] = [];
  for (let index = 0; index < SNAKE_START_LENGTH; index += 1) {
    snake.push({ x: centerX - index, y: centerY });
  }
  return {
    grid: safeGrid,
    snake,
    food: spawnFood(snake, random, safeGrid),
    direction: 'right',
    pendingDirection: 'right',
    score: 0,
    status: 'idle',
    won: false,
  };
}

/** Begin a fresh game immediately (used by "Play again" and Start). */
export function startSnakeGame(random: () => number = Math.random, grid = SNAKE_GRID): SnakeGameState {
  return { ...createSnakeGame(random, grid), status: 'running' };
}

export function setDirection(state: SnakeGameState, direction: Direction): SnakeGameState {
  if (direction === state.direction || direction === state.pendingDirection) return state;
  if (isOpposite(state.direction, direction)) return state;
  return { ...state, pendingDirection: direction };
}

export function togglePause(state: SnakeGameState): SnakeGameState {
  if (state.status === 'running') return { ...state, status: 'paused' };
  if (state.status === 'paused') return { ...state, status: 'running' };
  return state;
}

/** Advance the simulation by exactly one tick. Pure and deterministic for a given random source. */
export function stepSnake(state: SnakeGameState, random: () => number = Math.random): SnakeGameState {
  if (state.status !== 'running') return state;
  const direction = state.pendingDirection;
  const vector = VECTORS[direction];
  const head = state.snake[0];
  const nextHead: Point = { x: head.x + vector.x, y: head.y + vector.y };

  if (nextHead.x < 0 || nextHead.y < 0 || nextHead.x >= state.grid || nextHead.y >= state.grid) {
    return { ...state, direction, status: 'over', won: false };
  }

  const eating = state.food !== null && samePoint(nextHead, state.food);
  const bodyToCheck = eating ? state.snake : state.snake.slice(0, -1);
  if (bodyToCheck.some((segment) => samePoint(segment, nextHead))) {
    return { ...state, direction, status: 'over', won: false };
  }

  const nextSnake = [nextHead, ...state.snake];
  if (!eating) {
    nextSnake.pop();
    return { ...state, snake: nextSnake, direction, pendingDirection: direction };
  }

  const nextScore = state.score + 1;
  const nextFood = spawnFood(nextSnake, random, state.grid);
  if (!nextFood) {
    return {
      ...state,
      snake: nextSnake,
      food: null,
      direction,
      pendingDirection: direction,
      score: nextScore,
      status: 'over',
      won: true,
    };
  }
  return {
    ...state,
    snake: nextSnake,
    food: nextFood,
    direction,
    pendingDirection: direction,
    score: nextScore,
    status: 'running',
    won: false,
  };
}

/** Milliseconds between ticks. The snake speeds up as the score grows. */
export function snakeTickMs(score: number): number {
  return Math.max(70, 155 - Math.max(0, score) * 4);
}
