import { AlarmClock, Pause, Play, Plus, RotateCcw, Timer, Trash2, Globe2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatTime } from '../lib/fileKinds';
import { uid } from '../lib/ids';
import { useOS } from '../store/useOS';

interface Lap {
  id: string;
  total: number;
}
interface TimerEntry {
  id: string;
  label: string;
  remaining: number;
  running: boolean;
  duration: number;
}

const ZONES: Array<{ label: string; tz: string }> = [
  { label: 'Tokyo', tz: 'Asia/Tokyo' },
  { label: 'London', tz: 'Europe/London' },
  { label: 'New York', tz: 'America/New_York' },
  { label: 'San Francisco', tz: 'America/Los_Angeles' },
  { label: 'Sydney', tz: 'Australia/Sydney' },
];

function zoneTime(tz: string, now: Date): string {
  try {
    return now.toLocaleTimeString(undefined, { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return '—';
  }
}

export function Clock() {
  const [now, setNow] = useState(() => new Date());
  const [stopwatchElapsed, setStopwatchElapsed] = useState(0);
  const [stopwatchRunning, setStopwatchRunning] = useState(false);
  const [laps, setLaps] = useState<Lap[]>([]);
  const [timers, setTimers] = useState<TimerEntry[]>([]);
  const [minutes, setMinutes] = useState('5');
  const [seconds, setSeconds] = useState('0');
  const [label, setLabel] = useState('Tea');
  const [lastTick, setLastTick] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => {
      const next = new Date();
      setNow(next);
      const stamp = Date.now();
      const delta = (stamp - lastTick) / 1000;
      setLastTick(stamp);
      if (stopwatchRunning) setStopwatchElapsed((value) => value + delta);
      if (timers.some((timer) => timer.running)) {
        // Notifications are raised outside the state updater: React may run updaters
        // more than once (for example in StrictMode), which would duplicate them.
        const finished = timers.filter((timer) => timer.running && timer.remaining - delta <= 0);
        setTimers((previous) =>
          previous.map((timer) => {
            if (!timer.running) return timer;
            const remaining = timer.remaining - delta;
            if (remaining <= 0) return { ...timer, remaining: 0, running: false };
            return { ...timer, remaining };
          }),
        );
        for (const timer of finished) {
          useOS.getState().notify({ title: 'Timer finished', body: `“${timer.label}” has finished.`, appId: 'clock' });
        }
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [stopwatchRunning, timers, lastTick]);

  useEffect(() => {
    // Avoid a huge first delta when the clock tab was idle.
    setLastTick(Date.now());
  }, []);

  const startTimer = () => {
    const total = Math.max(1, (Number.parseInt(minutes, 10) || 0) * 60 + (Number.parseInt(seconds, 10) || 0));
    setTimers((previous) => [...previous, { id: uid('timer'), label: label.trim() || 'Timer', remaining: total, running: true, duration: total }]);
    setLabel('Timer');
  };

  const timeLabel = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  const dateLabel = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const analog = useMemo(() => ({ h: (now.getHours() % 12) * 30 + now.getMinutes() * 0.5, m: now.getMinutes() * 6, s: now.getSeconds() * 6 }), [now]);

  return (
    <div className="clock-app app-surface" data-testid="clock-app">
      <div className="clock__hero">
        <div className="clock__analog" aria-hidden="true">
          <span className="clock__hand clock__hand--hour" style={{ transform: `rotate(${analog.h}deg)` }} />
          <span className="clock__hand clock__hand--minute" style={{ transform: `rotate(${analog.m}deg)` }} />
          <span className="clock__hand clock__hand--second" style={{ transform: `rotate(${analog.s}deg)` }} />
          <span className="clock__pin" />
        </div>
        <div>
          <h2 data-testid="clock-time">{timeLabel}</h2>
          <p>{dateLabel}</p>
          <small>{now.toLocaleTimeString(undefined, { timeZoneName: 'short' })}</small>
        </div>
      </div>

      <div className="clock__panels">
        <section className="clock__panel">
          <h3><Timer size={16} /> Stopwatch</h3>
          <strong className="clock__display" data-testid="clock-stopwatch">{formatTime(stopwatchElapsed)}</strong>
          <div className="clock__controls">
            <button type="button" className="primary-button" onClick={() => setStopwatchRunning((value) => !value)} data-testid="clock-stopwatch-toggle">
              {stopwatchRunning ? <Pause size={15} /> : <Play size={15} />} {stopwatchRunning ? 'Pause' : stopwatchElapsed > 0 ? 'Resume' : 'Start'}
            </button>
            <button type="button" className="soft-button" onClick={() => setLaps((previous) => [{ id: uid('lap'), total: stopwatchElapsed }, ...previous])} disabled={stopwatchElapsed === 0}>Lap</button>
            <button type="button" className="soft-button" onClick={() => { setStopwatchRunning(false); setStopwatchElapsed(0); setLaps([]); }} disabled={stopwatchElapsed === 0 && laps.length === 0}><RotateCcw size={14} /> Reset</button>
          </div>
          {laps.length > 0 && (
            <ol className="clock__laps">
              {laps.map((lap, index) => <li key={lap.id}><span>Lap {laps.length - index}</span><em>{formatTime(lap.total)}</em></li>)}
            </ol>
          )}
        </section>

        <section className="clock__panel">
          <h3><AlarmClock size={16} /> Timers</h3>
          <form className="clock__timer-form" onSubmit={(event) => { event.preventDefault(); startTimer(); }}>
            <input value={minutes} onChange={(e) => setMinutes(e.target.value)} type="number" min="0" max="999" aria-label="Timer minutes" data-testid="clock-timer-minutes" />
            <span>:</span>
            <input value={seconds} onChange={(e) => setSeconds(e.target.value)} type="number" min="0" max="59" aria-label="Timer seconds" data-testid="clock-timer-seconds" />
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" aria-label="Timer label" data-testid="clock-timer-label" />
            <button type="submit" className="primary-button" data-testid="clock-timer-add"><Plus size={14} /> Start</button>
          </form>
          <div className="clock__timers">
            {timers.length === 0 && <p className="app-empty">No timers running.</p>}
            {timers.map((timer) => (
              <div className="clock__timer" key={timer.id} data-testid={`clock-timer-${timer.id}`}>
                <div>
                  <strong>{timer.label}</strong>
                  <small>{formatTime(timer.remaining)} of {formatTime(timer.duration)}</small>
                </div>
                <div className="clock__timer-actions">
                  <button type="button" className="icon-button" onClick={() => setTimers((prev) => prev.map((entry) => entry.id === timer.id ? { ...entry, running: !entry.running } : entry))} aria-label={timer.running ? `Pause ${timer.label}` : `Resume ${timer.label}`}>
                    {timer.running ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                  <button type="button" className="icon-button icon-button--danger" onClick={() => setTimers((prev) => prev.filter((entry) => entry.id !== timer.id))} aria-label={`Remove ${timer.label}`}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="clock__world">
        <h3><Globe2 size={16} /> World clock</h3>
        <div className="clock__zones">
          {ZONES.map((zone) => (
            <div className="clock__zone" key={zone.tz}>
              <span>{zone.label}</span>
              <strong>{zoneTime(zone.tz, now)}</strong>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
