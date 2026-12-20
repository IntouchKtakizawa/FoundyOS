import { describe, expect, it } from 'vitest';
import {
  SNAKE_GRID,
  SNAKE_START_LENGTH,
  createSnakeGame,
  isOpposite,
  samePoint,
  setDirection,
  snakeTickMs,
  spawnFood,
  startSnakeGame,
  stepSnake,
  togglePause,
} from '../src/lib/snake';
import type { Direction, Point, SnakeGameState } from '../src/lib/snake';

/** A running game with a hand-built snake and food for deterministic assertions. */
function custom(
  snake: Point[],
  options: { direction?: Direction; food?: Point | null; grid?: number; status?: SnakeGameState['status'] } = {},
): SnakeGameState {
  const direction = options.direction ?? 'right';
  return {
    grid: options.grid ?? 20,
    snake,
    food: options.food === undefined ? { x: 0, y: 0 } : options.food,
    direction,
    pendingDirection: direction,
    score: 0,
    status: options.status ?? 'running',
    won: false,
  };
}

describe('helpers', () => {
  it('compares points and directions', () => {
    expect(samePoint({ x: 1, y: 2 }, { x: 1, y: 2 })).toBe(true);
    expect(samePoint({ x: 1, y: 2 }, { x: 2, y: 1 })).toBe(false);
    expect(isOpposite('up', 'down')).toBe(true);
    expect(isOpposite('left', 'right')).toBe(true);
    expect(isOpposite('up', 'left')).toBe(false);
    expect(isOpposite('right', 'right')).toBe(false);
  });

  it('spawns food only on free cells', () => {
    const snake = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ];
    const grid = 3;
    // Free cells in row-major order: (2,0), (0,1), (1,1), (2,1), (0,2), (1,2), (2,2).
    expect(spawnFood(snake, () => 0, grid)).toEqual({ x: 2, y: 0 });
    expect(spawnFood(snake, () => 0.5, grid)).toEqual({ x: 2, y: 1 });
    expect(spawnFood(snake, () => 0.999999, grid)).toEqual({ x: 2, y: 2 });
    // Out-of-range random sources are clamped.
    expect(spawnFood(snake, () => -5, grid)).toEqual({ x: 2, y: 0 });
    expect(spawnFood(snake, () => 7, grid)).toEqual({ x: 2, y: 2 });
  });

  it('returns null when the board is full', () => {
    const snake: Point[] = [];
    for (let y = 0; y < 2; y += 1) {
      for (let x = 0; x < 2; x += 1) snake.push({ x, y });
    }
    expect(spawnFood(snake, () => 0.5, 2)).toBeNull();
  });

  it('speeds up with score down to a floor', () => {
    expect(snakeTickMs(0)).toBe(155);
    expect(snakeTickMs(5)).toBe(135);
    expect(snakeTickMs(20)).toBe(75);
    expect(snakeTickMs(30)).toBe(70);
    expect(snakeTickMs(1000)).toBe(70);
    expect(snakeTickMs(-4)).toBe(155);
  });
});

describe('createSnakeGame / startSnakeGame', () => {
  it('creates a centred four-segment snake that is idle until started', () => {
    const game = createSnakeGame(() => 0, 20);
    expect(game.grid).toBe(SNAKE_GRID);
    expect(game.snake).toEqual([
      { x: 10, y: 10 },
      { x: 9, y: 10 },
      { x: 8, y: 10 },
      { x: 7, y: 10 },
    ]);
    expect(game.snake).toHaveLength(SNAKE_START_LENGTH);
    expect(game.direction).toBe('right');
    expect(game.pendingDirection).toBe('right');
    expect(game.status).toBe('idle');
    expect(game.score).toBe(0);
    expect(game.won).toBe(false);
    expect(game.food).toEqual({ x: 0, y: 0 });
  });

  it('never places food on the snake', () => {
    for (const value of [0, 0.01, 0.13, 0.5, 0.77, 0.999999]) {
      const game = createSnakeGame(() => value, 20);
      expect(game.food).not.toBeNull();
      expect(game.snake.some((segment) => samePoint(segment, game.food!))).toBe(false);
    }
  });

  it('clamps tiny grids so the starting snake always fits', () => {
    expect(createSnakeGame(() => 0, 3).grid).toBe(SNAKE_START_LENGTH + 2);
    expect(createSnakeGame(() => 0, 8.9).grid).toBe(8);
  });

  it('startSnakeGame returns a fresh running game', () => {
    const idle = createSnakeGame(() => 0, 20);
    const running = startSnakeGame(() => 0, 20);
    expect(running.status).toBe('running');
    expect(running).not.toBe(idle);
    expect(running.snake).not.toBe(idle.snake);
    expect(running.snake).toEqual(idle.snake);
  });
});

describe('setDirection', () => {
  it('queues a valid turn in pendingDirection', () => {
    const game = startSnakeGame(() => 0, 20);
    const turned = setDirection(game, 'down');
    expect(turned.pendingDirection).toBe('down');
    expect(turned.direction).toBe('right');
    expect(game.pendingDirection).toBe('right');
  });

  it('ignores the current, pending and opposite directions', () => {
    const game = startSnakeGame(() => 0, 20);
    expect(setDirection(game, 'right')).toBe(game);
    expect(setDirection(game, 'left')).toBe(game);
    const up = setDirection(game, 'up');
    expect(setDirection(up, 'up')).toBe(up);
  });

  it('blocks a reversal relative to the committed direction after a tick', () => {
    let game = setDirection(startSnakeGame(() => 0, 20), 'up');
    game = stepSnake(game, () => 0);
    expect(game.direction).toBe('up');
    expect(setDirection(game, 'down')).toBe(game);
    expect(setDirection(game, 'left').pendingDirection).toBe('left');
  });
});

describe('togglePause', () => {
  it('pauses and resumes a running game', () => {
    const running = startSnakeGame(() => 0, 20);
    const paused = togglePause(running);
    expect(paused.status).toBe('paused');
    expect(togglePause(paused).status).toBe('running');
  });

  it('does nothing for idle or finished games', () => {
    const idle = createSnakeGame(() => 0, 20);
    expect(togglePause(idle)).toBe(idle);
    const over = custom([{ x: 0, y: 0 }], { status: 'over' });
    expect(togglePause(over)).toBe(over);
  });
});

describe('stepSnake movement', () => {
  it('does nothing unless the game is running', () => {
    const idle = createSnakeGame(() => 0, 20);
    expect(stepSnake(idle)).toBe(idle);
    const paused = { ...startSnakeGame(() => 0, 20), status: 'paused' as const };
    expect(stepSnake(paused)).toBe(paused);
    const over = custom([{ x: 0, y: 0 }], { status: 'over' });
    expect(stepSnake(over)).toBe(over);
  });

  it('moves the head one cell and drops the tail without mutating the input', () => {
    const game = custom([
      { x: 5, y: 5 },
      { x: 4, y: 5 },
      { x: 3, y: 5 },
      { x: 2, y: 5 },
    ]);
    const snapshot = JSON.stringify(game);
    const next = stepSnake(game, () => 0);
    expect(next.snake).toEqual([
      { x: 6, y: 5 },
      { x: 5, y: 5 },
      { x: 4, y: 5 },
      { x: 3, y: 5 },
    ]);
    expect(next.score).toBe(0);
    expect(next.status).toBe('running');
    expect(JSON.stringify(game)).toBe(snapshot);
  });

  it('applies the queued direction on the next tick and clears it', () => {
    let game = setDirection(startSnakeGame(() => 0, 20), 'down');
    game = stepSnake(game, () => 0);
    expect(game.snake[0]).toEqual({ x: 10, y: 11 });
    expect(game.direction).toBe('down');
    expect(game.pendingDirection).toBe('down');
    // A direction queued before the previous tick had been applied is not kept.
    const queued = setDirection(game, 'left');
    expect(queued.pendingDirection).toBe('left');
    const moved = stepSnake(queued, () => 0);
    expect(moved.snake[0]).toEqual({ x: 9, y: 11 });
    expect(moved.direction).toBe('left');
  });

  it('moves in every direction', () => {
    const base = [{ x: 5, y: 5 }];
    const food = { x: 19, y: 19 };
    expect(stepSnake(custom(base, { direction: 'left', food })).snake[0]).toEqual({ x: 4, y: 5 });
    expect(stepSnake(custom(base, { direction: 'right', food })).snake[0]).toEqual({ x: 6, y: 5 });
    expect(stepSnake(custom(base, { direction: 'up', food })).snake[0]).toEqual({ x: 5, y: 4 });
    expect(stepSnake(custom(base, { direction: 'down', food })).snake[0]).toEqual({ x: 5, y: 6 });
  });
});

describe('stepSnake eating and growth', () => {
  it('grows, scores and respawns food when the head reaches it', () => {
    const game = custom(
      [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
        { x: 3, y: 5 },
        { x: 2, y: 5 },
      ],
      { food: { x: 6, y: 5 } },
    );
    const next = stepSnake(game, () => 0);
    expect(next.snake).toHaveLength(5);
    expect(next.snake[0]).toEqual({ x: 6, y: 5 });
    expect(next.snake[4]).toEqual({ x: 2, y: 5 });
    expect(next.score).toBe(1);
    expect(next.status).toBe('running');
    expect(next.food).toEqual({ x: 0, y: 0 });
    expect(next.snake.some((segment) => samePoint(segment, next.food!))).toBe(false);
  });

  it('declares a win when the snake fills the board', () => {
    const grid = 6;
    // The snake covers every cell except (1, 0); the head at (0, 0) moves right into it.
    const rest: Point[] = [];
    for (let y = 0; y < grid; y += 1) {
      for (let x = 0; x < grid; x += 1) {
        if (x === 0 && y === 0) continue;
        if (x === 1 && y === 0) continue;
        rest.push({ x, y });
      }
    }
    const snake = [{ x: 0, y: 0 }, ...rest];
    expect(snake).toHaveLength(grid * grid - 1);
    const full = custom(snake, { food: { x: 1, y: 0 }, grid });
    const next = stepSnake(full, () => 0);
    expect(next.snake).toHaveLength(grid * grid);
    expect(next.food).toBeNull();
    expect(next.score).toBe(1);
    expect(next.status).toBe('over');
    expect(next.won).toBe(true);
    // A finished game no longer advances.
    expect(stepSnake(next, () => 0)).toBe(next);
  });
});

describe('stepSnake collisions', () => {
  it('ends the game at every wall and leaves the snake in place', () => {
    const right = custom(
      [
        { x: 19, y: 10 },
        { x: 18, y: 10 },
        { x: 17, y: 10 },
        { x: 16, y: 10 },
      ],
      { food: { x: 0, y: 0 } },
    );
    const afterRight = stepSnake(right, () => 0);
    expect(afterRight.status).toBe('over');
    expect(afterRight.won).toBe(false);
    expect(afterRight.snake).toBe(right.snake);
    expect(afterRight.direction).toBe('right');

    const left = custom([{ x: 0, y: 5 }], { direction: 'left', food: { x: 19, y: 19 } });
    expect(stepSnake(left).status).toBe('over');

    const top = custom([{ x: 5, y: 0 }], { direction: 'up', food: { x: 19, y: 19 } });
    expect(stepSnake(top).status).toBe('over');

    const bottom = custom([{ x: 5, y: 19 }], { direction: 'down', food: { x: 19, y: 19 } });
    expect(stepSnake(bottom).status).toBe('over');
  });

  it('ends the game when the head runs into the body', () => {
    const game = custom(
      [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
        { x: 4, y: 6 },
        { x: 5, y: 6 },
        { x: 6, y: 6 },
      ],
      { direction: 'down', food: { x: 19, y: 19 } },
    );
    const next = stepSnake(game, () => 0);
    expect(next.status).toBe('over');
    expect(next.won).toBe(false);
    expect(next.snake).toBe(game.snake);
  });

  it('allows moving into the cell the tail is leaving', () => {
    const game = custom(
      [
        { x: 5, y: 5 },
        { x: 6, y: 5 },
        { x: 6, y: 6 },
        { x: 5, y: 6 },
      ],
      { direction: 'down', food: { x: 19, y: 19 } },
    );
    const next = stepSnake(game, () => 0);
    expect(next.status).toBe('running');
    expect(next.snake).toEqual([
      { x: 5, y: 6 },
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 6, y: 6 },
    ]);
  });

  it('does not grow when the head simply moves into the vacated tail cell', () => {
    const game = custom(
      [
        { x: 5, y: 5 },
        { x: 6, y: 5 },
        { x: 6, y: 6 },
        { x: 5, y: 6 },
      ],
      { direction: 'down', food: { x: 19, y: 19 } },
    );
    const next = stepSnake(game, () => 0);
    expect(next.score).toBe(0);
    expect(next.snake).toHaveLength(4);
    expect(next.status).toBe('running');
  });
});
