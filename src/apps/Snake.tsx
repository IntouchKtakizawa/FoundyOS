import {
  Gauge,
  Pause,
  Play,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  createSnakeGame,
  setDirection,
  snakeTickMs,
  startSnakeGame,
  stepSnake,
  togglePause,
} from '../lib/snake';
import type { Direction, Point, SnakeGameState } from '../lib/snake';
import { useOS } from '../store/useOS';
import type { SnakeScore } from '../types';

const KEY_DIRECTIONS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  W: 'up',
  S: 'down',
  A: 'left',
  D: 'right',
};

const DIRECTION_VECTORS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawGame(
  canvas: HTMLCanvasElement,
  game: SnakeGameState,
  size: number,
) {
  const context = canvas.getContext('2d');
  if (!context || size <= 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pixelSize = Math.max(1, Math.round(size * dpr));
  if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
    canvas.width = pixelSize;
    canvas.height = pixelSize;
  }
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, size, size);

  const cell = size / game.grid;

  // Board backdrop with a soft glow and subtle checker pattern.
  const backdrop = context.createLinearGradient(0, 0, size, size);
  backdrop.addColorStop(0, '#0c162b');
  backdrop.addColorStop(0.55, '#0a1120');
  backdrop.addColorStop(1, '#101a2f');
  context.fillStyle = backdrop;
  context.fillRect(0, 0, size, size);

  for (let y = 0; y < game.grid; y += 1) {
    for (let x = 0; x < game.grid; x += 1) {
      if ((x + y) % 2 === 0) {
        context.fillStyle = 'rgba(125, 211, 252, 0.035)';
        context.fillRect(x * cell, y * cell, cell, cell);
      }
    }
  }
  context.strokeStyle = 'rgba(148, 163, 184, 0.055)';
  context.lineWidth = 1;
  for (let index = 1; index < game.grid; index += 1) {
    const position = Math.round(index * cell) + 0.5;
    context.beginPath();
    context.moveTo(position, 0);
    context.lineTo(position, size);
    context.moveTo(0, position);
    context.lineTo(size, position);
    context.stroke();
  }

  // Food: a glowing fruit with a small highlight and leaf.
  if (game.food) {
    const cx = (game.food.x + 0.5) * cell;
    const cy = (game.food.y + 0.5) * cell;
    const radius = cell * 0.31;
    const glow = context.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 2.3);
    glow.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(cx, cy, radius * 2.3, 0, Math.PI * 2);
    context.fill();

    const fruit = context.createRadialGradient(
      cx - radius * 0.35,
      cy - radius * 0.4,
      radius * 0.15,
      cx,
      cy,
      radius * 1.1,
    );
    fruit.addColorStop(0, '#fde68a');
    fruit.addColorStop(0.4, '#fb923c');
    fruit.addColorStop(1, '#ef4444');
    context.fillStyle = fruit;
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = 'rgba(255, 255, 255, 0.72)';
    context.beginPath();
    context.arc(cx - radius * 0.32, cy - radius * 0.36, radius * 0.2, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = '#34d399';
    context.beginPath();
    context.ellipse(cx + radius * 0.3, cy - radius * 1.02, radius * 0.42, radius * 0.2, -0.6, 0, Math.PI * 2);
    context.fill();
  }

  // Snake body from tail to head, with a smooth colour gradient.
  const total = game.snake.length;
  context.save();
  context.shadowColor = 'rgba(52, 211, 153, 0.5)';
  context.shadowBlur = cell * 0.55;
  for (let index = total - 1; index >= 0; index -= 1) {
    const segment = game.snake[index];
    const progress = total <= 1 ? 0 : index / (total - 1);
    const inset = cell * 0.085 + progress * cell * 0.035;
    const x = segment.x * cell + inset;
    const y = segment.y * cell + inset;
    const segmentSize = cell - inset * 2;
    const gradient = context.createLinearGradient(x, y, x + segmentSize, y + segmentSize);
    if (index === 0) {
      gradient.addColorStop(0, '#a7f3d0');
      gradient.addColorStop(0.5, '#34d399');
      gradient.addColorStop(1, '#10b981');
    } else {
      gradient.addColorStop(0, `rgba(52, 211, 153, ${0.96 - progress * 0.3})`);
      gradient.addColorStop(1, `rgba(13, 148, 136, ${0.92 - progress * 0.28})`);
    }
    context.fillStyle = gradient;
    roundedRect(context, x, y, segmentSize, segmentSize, cell * 0.32);
    context.fill();
  }
  context.restore();

  // Subtle inner highlight on the head and direction-aware eyes.
  const head = game.snake[0];
  if (head) {
    const inset = cell * 0.085;
    const x = head.x * cell + inset;
    const y = head.y * cell + inset;
    const headSize = cell - inset * 2;
    context.fillStyle = 'rgba(255, 255, 255, 0.16)';
    roundedRect(context, x + cell * 0.1, y + cell * 0.08, headSize * 0.55, headSize * 0.22, cell * 0.1);
    context.fill();

    const vector = DIRECTION_VECTORS[game.direction];
    const perpendicular = { x: -vector.y, y: vector.x };
    const center = { x: (head.x + 0.5) * cell, y: (head.y + 0.5) * cell };
    const eyeOffsetForward = cell * 0.19;
    const eyeOffsetSide = cell * 0.19;
    const eyeRadius = Math.max(1.8, cell * 0.115);
    for (const side of [-1, 1]) {
      const ex = center.x + vector.x * eyeOffsetForward + perpendicular.x * eyeOffsetSide * side;
      const ey = center.y + vector.y * eyeOffsetForward + perpendicular.y * eyeOffsetSide * side;
      context.fillStyle = '#f8fafc';
      context.beginPath();
      context.arc(ex, ey, eyeRadius, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#0f172a';
      context.beginPath();
      context.arc(ex + vector.x * eyeRadius * 0.38, ey + vector.y * eyeRadius * 0.38, eyeRadius * 0.52, 0, Math.PI * 2);
      context.fill();
    }
  }
}

function formatScoreDate(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(timestamp));
  } catch {
    return '—';
  }
}

export function Snake() {
  const scores = useOS((state) => state.snakeScores);
  const addSnakeScore = useOS((state) => state.addSnakeScore);
  const clearSnakeScores = useOS((state) => state.clearSnakeScores);
  const activeWindowId = useOS((state) => state.activeWindowId);
  const isActive = activeWindowId === 'snake';

  const [game, setGame] = useState<SnakeGameState>(() => createSnakeGame());
  const [boardSize, setBoardSize] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const submittedRef = useRef(false);
  const runStartBestRef = useRef(scores[0]?.score ?? 0);
  const bestScore = scores[0]?.score ?? 0;
  const gameRef = useRef(game);
  gameRef.current = game;

  const beginNewGame = useCallback(() => {
    submittedRef.current = false;
    runStartBestRef.current = useOS.getState().snakeScores[0]?.score ?? 0;
    setGame(startSnakeGame());
    window.setTimeout(() => rootRef.current?.focus({ preventScroll: true }), 0);
  }, []);

  const handleTogglePause = useCallback(() => {
    setGame((previous) => togglePause(previous));
  }, []);

  // Measure the available board space so the game always fits its window.
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const measure = () => {
      const bounds = area.getBoundingClientRect();
      const next = Math.max(0, Math.floor(Math.min(bounds.width, bounds.height)));
      setBoardSize((previous) => (Math.abs(previous - next) > 0.5 ? next : previous));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  // Advance the game on a timer whose speed grows with the score.
  useEffect(() => {
    if (game.status !== 'running') return;
    const timer = window.setInterval(() => {
      setGame((previous) => (previous.status === 'running' ? stepSnake(previous) : previous));
    }, snakeTickMs(game.score));
    return () => window.clearInterval(timer);
  }, [game.status, game.score]);

  // Persist a completed run's score once.
  useEffect(() => {
    if (game.status !== 'over' || submittedRef.current) return;
    submittedRef.current = true;
    if (game.score > 0) addSnakeScore(game.score);
  }, [game.status, game.score, addSnakeScore]);

  // Auto-pause when another window takes focus so a run is never lost while multitasking.
  // When Snake becomes the active window, take keyboard focus back to the game itself:
  // clicking the title bar does not move focus, so Space would otherwise re-trigger
  // whichever button (dock icon, menu item) was focused last.
  useEffect(() => {
    if (isActive) {
      rootRef.current?.focus({ preventScroll: true });
      return;
    }
    setGame((previous) => (previous.status === 'running' ? { ...previous, status: 'paused' } : previous));
  }, [isActive]);

  // Redraw whenever state or board size changes.
  useEffect(() => {
    if (!canvasRef.current || boardSize <= 0) return;
    drawGame(canvasRef.current, game, boardSize);
  }, [game, boardSize]);

  // Keyboard controls only while Snake is the active window.
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const direction = KEY_DIRECTIONS[event.key];
      const onButton = Boolean(target?.closest('button'));
      if (direction) {
        event.preventDefault();
        const current = gameRef.current;
        if (current.status === 'over') return;
        setGame((previous) => {
          if (previous.status === 'idle') {
            submittedRef.current = false;
            runStartBestRef.current = useOS.getState().snakeScores[0]?.score ?? 0;
            return setDirection(startSnakeGame(), direction);
          }
          if (previous.status !== 'running') return previous;
          return setDirection(previous, direction);
        });
        return;
      }
      if (event.key === ' ' || event.key === 'Enter') {
        if (onButton) return;
        event.preventDefault();
        const current = gameRef.current;
        if (current.status === 'idle' || current.status === 'over') {
          beginNewGame();
        } else if (current.status === 'running' || current.status === 'paused') {
          if (event.key === ' ' || current.status === 'paused') handleTogglePause();
        }
        return;
      }
      if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') {
        if (onButton) return;
        const current = gameRef.current;
        if (current.status === 'running' || current.status === 'paused') {
          event.preventDefault();
          handleTogglePause();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, beginNewGame, handleTogglePause]);

  const status = game.status;
  const overlayVisible = status !== 'running';
  const isNewBest = status === 'over' && game.score > 0 && game.score > runStartBestRef.current;
  const overlayTitle =
    status === 'idle'
      ? 'Ready to play?'
      : status === 'paused'
        ? 'Game paused'
        : game.won
          ? 'Board cleared!'
          : 'Game over';
  const overlayMessage =
    status === 'idle'
      ? 'Steer with the arrow keys or W A S D. Eat the glowing fruit and avoid walls and your tail.'
      : status === 'paused'
        ? 'The game paused when Snake lost focus. Resume whenever you are ready.'
        : isNewBest
          ? `New personal best — ${game.score} point${game.score === 1 ? '' : 's'}!`
          : game.won
            ? `You filled the entire board and scored ${game.score} points!`
            : `You scored ${game.score} point${game.score === 1 ? '' : 's'}. ${
                game.score > 0 ? 'Your run was added to the leaderboard.' : 'Eat some fruit to get on the board.'
              }`;
  const overlayActionLabel =
    status === 'idle' ? 'Start game' : status === 'paused' ? 'Resume' : 'Play again';
  const speedLabel = `${Math.round(1000 / snakeTickMs(game.score))} cells/s`;

  return (
    <div
      className="snake"
      ref={rootRef}
      tabIndex={-1}
      data-testid="snake-app"
      data-status={status}
      aria-label="Snake game"
    >
      <div className="snake__layout">
        <div className="snake__board-area" ref={areaRef}>
          <div
            className="snake__board-shell"
            style={boardSize > 0 ? { width: boardSize, height: boardSize } : undefined}
          >
            <canvas
              ref={canvasRef}
              className="snake__canvas"
              width={640}
              height={640}
              aria-label={`Snake board. Score ${game.score}.`}
            />
            <div className="snake__hud" aria-hidden="true">
              <span className="snake__hud-chip">
                <Trophy size={13} /> {game.score}
              </span>
              <span className="snake__hud-chip snake__hud-chip--muted">
                <Gauge size={13} /> {speedLabel}
              </span>
            </div>
            {overlayVisible && (
              <div className="snake__overlay" data-testid="snake-overlay">
                <div className="snake__overlay-card">
                  <span className="snake__overlay-icon" aria-hidden="true">
                    {status === 'paused' ? <Pause size={25} /> : status === 'over' ? <Trophy size={25} /> : <Play size={25} />}
                  </span>
                  <h3>{overlayTitle}</h3>
                  <p>{overlayMessage}</p>
                  {status === 'over' && game.score > 0 && (
                    <div className="snake__final-score">
                      <strong>{game.score}</strong>
                      <span>points this run</span>
                    </div>
                  )}
                  <button
                    type="button"
                    className="primary-button snake__overlay-button"
                    onClick={() => (status === 'paused' ? handleTogglePause() : beginNewGame())}
                    data-testid="snake-action"
                  >
                    {status === 'paused' ? <Play size={16} /> : <RotateCcw size={16} />}
                    {overlayActionLabel}
                  </button>
                  <small>Space / Enter also {status === 'paused' ? 'resumes' : 'starts'} · Arrows or WASD steer</small>
                </div>
              </div>
            )}
          </div>
        </div>

        <aside className="snake__side">
          <div className="snake__stats">
            <div className="snake__stat snake__stat--primary">
              <span>Score</span>
              <strong data-testid="snake-score">{game.score}</strong>
            </div>
            <div className="snake__stat">
              <span>Best</span>
              <strong data-testid="snake-best">{Math.max(bestScore, game.score)}</strong>
            </div>
            <div className="snake__stat">
              <span>Length</span>
              <strong>{game.snake.length}</strong>
            </div>
          </div>

          {status === 'running' && (
            <button
              type="button"
              className="soft-button snake__pause-button"
              onClick={handleTogglePause}
              data-testid="snake-pause"
            >
              <Pause size={15} aria-hidden="true" /> Pause
            </button>
          )}

          <div className="snake__scores">
            <div className="snake__scores-head">
              <h3>
                <Trophy size={15} aria-hidden="true" /> High scores
              </h3>
              {scores.length > 0 && (
                <button
                  type="button"
                  className="snake__clear"
                  onClick={() => setConfirmClear(true)}
                  data-testid="snake-clear-scores"
                >
                  Clear
                </button>
              )}
            </div>
            {scores.length === 0 ? (
              <div className="snake__scores-empty">
                <Trophy size={22} aria-hidden="true" />
                <p>No scores yet. Finish a run to claim the top spot.</p>
              </div>
            ) : (
              <ol className="snake__score-list" data-testid="snake-score-list">
                {scores.slice(0, 5).map((score: SnakeScore, index: number) => (
                  <li key={score.id} className={index === 0 ? 'is-top' : ''}>
                    <span className="snake__rank">{index + 1}</span>
                    <span className="snake__score-value">{score.score}</span>
                    <span className="snake__score-date">{formatScoreDate(score.date)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <p className="snake__tip">
            <strong>Tip:</strong> quick double turns are blocked fairly, and Space pauses while you plan
            your next move.
          </p>
        </aside>
      </div>

      {confirmClear && (
        <div className="dialog-backdrop">
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="snake-clear-title">
            <div className="dialog__icon dialog__icon--danger">
              <Trophy size={22} aria-hidden="true" />
            </div>
            <h3 id="snake-clear-title">Clear high scores?</h3>
            <p>This removes all saved Snake scores from this browser. You cannot undo this.</p>
            <div className="dialog__actions">
              <button type="button" className="soft-button" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="primary-button primary-button--danger"
                onClick={() => {
                  clearSnakeScores();
                  setConfirmClear(false);
                }}
                data-testid="snake-clear-confirm"
              >
                Clear scores
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
