import {
  Activity,
  Cpu,
  FlaskConical,
  HardDrive,
  MemoryStick,
  Pause,
  Play,
  Timer,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';

const HISTORY_LENGTH = 48;
const SIMULATED_RAM_GB = 16;
const SIMULATED_CORES = 8;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const round1 = (value: number) => Math.round(value * 10) / 10;

function initialSeries(length: number, base: number, amplitude: number, phase: number): number[] {
  return Array.from({ length }, (_, index) => {
    const value =
      base +
      Math.sin((index + phase) / 4.2) * amplitude +
      Math.sin((index + phase) / 1.7) * amplitude * 0.35;
    return round1(clamp(value, 3, 97));
  });
}

function formatUptime(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

interface ProcessSeed {
  name: string;
  detail: string;
  weight: number;
  memory: number;
}

const PROCESS_SEEDS: ProcessSeed[] = [
  { name: 'Glass Compositor', detail: 'Window rendering', weight: 0.34, memory: 412 },
  { name: 'foundysh', detail: 'Terminal session', weight: 0.05, memory: 86 },
  { name: 'Files Indexer', detail: 'Virtual filesystem', weight: 0.12, memory: 148 },
  { name: 'Text Editor', detail: 'Document buffer', weight: 0.1, memory: 196 },
  { name: 'Snake', detail: 'Arcade runtime', weight: 0.16, memory: 124 },
  { name: 'System Monitor', detail: 'Simulation engine', weight: 0.08, memory: 110 },
  { name: 'Notification Service', detail: 'Background helper', weight: 0.04, memory: 64 },
];

interface MetricChartProps {
  values: number[];
  gradientId: string;
  tone: 'cpu' | 'ram';
  label: string;
}

function MetricChart({ values, gradientId, tone, label }: MetricChartProps) {
  const width = 600;
  const height = 180;
  const count = Math.max(1, values.length - 1);
  const points = values.map((value, index) => {
    const x = (index / count) * width;
    const y = height - 7 - (clamp(value, 0, 100) / 100) * (height - 14);
    return [x, y] as const;
  });
  const line = points
    .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  const area = `${line} L${width},${height} L0,${height} Z`;

  return (
    <div className={`monitor__chart monitor__chart--${tone}`}>
      <div className="monitor__chart-grid" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={label}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.4" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gradientId})`} />
        <path
          d={line}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="monitor__chart-axis" aria-hidden="true">
        <span>100%</span>
        <span>50%</span>
        <span>0%</span>
      </div>
    </div>
  );
}

export function SystemMonitor() {
  const [running, setRunning] = useState(true);
  const [tick, setTick] = useState(0);
  const [cpuHistory, setCpuHistory] = useState<number[]>(() => initialSeries(HISTORY_LENGTH, 43, 11, 2));
  const [ramHistory, setRamHistory] = useState<number[]>(() => initialSeries(HISTORY_LENGTH, 57, 5, 7));

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setTick((value) => value + 1);
      setCpuHistory((previous) => {
        const last = previous[previous.length - 1] ?? 42;
        const phase = Date.now() / 7000;
        const target = 45 + Math.sin(phase) * 17 + Math.sin(phase * 2.7) * 6;
        const next = clamp(last + (target - last) * 0.26 + (Math.random() - 0.5) * 15, 4, 96);
        return [...previous.slice(1), round1(next)];
      });
      setRamHistory((previous) => {
        const last = previous[previous.length - 1] ?? 57;
        const target = 58 + Math.sin(Date.now() / 13000) * 6.5;
        const next = clamp(last + (target - last) * 0.18 + (Math.random() - 0.5) * 1.4, 38, 86);
        return [...previous.slice(1), round1(next)];
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const cpu = cpuHistory[cpuHistory.length - 1] ?? 0;
  const ram = ramHistory[ramHistory.length - 1] ?? 0;
  const ramUsed = (ram / 100) * SIMULATED_RAM_GB;
  const uptimeSeconds = 4 * 3600 + 12 * 60 + 8 + tick;

  const cores = useMemo(
    () =>
      Array.from({ length: SIMULATED_CORES }, (_, index) => {
        const jitter = Math.sin(tick * 0.7 + index * 1.9) * 11 + (index % 3 - 1) * 4;
        return round1(clamp(cpu + jitter, 2, 99));
      }),
    [cpu, tick],
  );

  const processes = useMemo(
    () =>
      PROCESS_SEEDS.map((seed, index) => ({
        ...seed,
        cpu: round1(clamp(cpu * seed.weight * (0.82 + 0.36 * Math.abs(Math.sin(tick * 0.5 + index))), 0.1, 99)),
        memory: Math.round(seed.memory + Math.sin(tick * 0.4 + index * 1.3) * 14),
      })).sort((a, b) => b.cpu - a.cpu),
    [cpu, tick],
  );

  return (
    <div className="monitor" data-testid="monitor-app">
      <div className="monitor__scroll">
        <header className="monitor__header">
          <div>
            <div className="monitor__title-row">
              <h2>System Monitor</h2>
              <span className="monitor__sim-badge" data-testid="monitor-sim-badge">
                <FlaskConical size={13} aria-hidden="true" />
                Simulated data
              </span>
            </div>
            <p>Animated performance metrics generated by the FoundyOS simulator.</p>
          </div>
          <button
            type="button"
            className="soft-button"
            onClick={() => setRunning((value) => !value)}
            data-testid="monitor-toggle"
          >
            {running ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
            <span>{running ? 'Pause simulation' : 'Resume simulation'}</span>
          </button>
        </header>

        <div className="monitor__notice" role="note">
          <Activity size={16} aria-hidden="true" />
          <span>
            <strong>Simulation mode:</strong> these CPU, memory and process figures are generated locally
            for demonstration. They do not measure your real device.
          </span>
        </div>

        <div className="monitor__charts">
          <section className="monitor__card monitor__metric" aria-labelledby="monitor-cpu-heading">
            <div className="monitor__metric-head">
              <div className="monitor__metric-label">
                <span className="monitor__metric-icon monitor__metric-icon--cpu">
                  <Cpu size={17} aria-hidden="true" />
                </span>
                <div>
                  <h3 id="monitor-cpu-heading">CPU usage</h3>
                  <small>All simulated cores</small>
                </div>
              </div>
              <div className="monitor__metric-value">
                <strong data-testid="monitor-cpu-value">{cpu.toFixed(1)}%</strong>
                <span className={running ? 'is-live' : 'is-paused'}>{running ? 'Live simulation' : 'Paused'}</span>
              </div>
            </div>
            <MetricChart
              values={cpuHistory}
              gradientId="monitor-cpu-gradient"
              tone="cpu"
              label={`Simulated CPU usage, currently ${cpu.toFixed(1)} percent`}
            />
          </section>

          <section className="monitor__card monitor__metric" aria-labelledby="monitor-ram-heading">
            <div className="monitor__metric-head">
              <div className="monitor__metric-label">
                <span className="monitor__metric-icon monitor__metric-icon--ram">
                  <MemoryStick size={17} aria-hidden="true" />
                </span>
                <div>
                  <h3 id="monitor-ram-heading">Memory</h3>
                  <small>{SIMULATED_RAM_GB} GB simulated RAM</small>
                </div>
              </div>
              <div className="monitor__metric-value">
                <strong data-testid="monitor-ram-value">{ram.toFixed(1)}%</strong>
                <span>
                  {ramUsed.toFixed(1)} GB of {SIMULATED_RAM_GB} GB
                </span>
              </div>
            </div>
            <MetricChart
              values={ramHistory}
              gradientId="monitor-ram-gradient"
              tone="ram"
              label={`Simulated memory usage, currently ${ram.toFixed(1)} percent`}
            />
          </section>
        </div>

        <div className="monitor__lower">
          <section className="monitor__card monitor__cores" aria-labelledby="monitor-cores-heading">
            <div className="monitor__section-head">
              <h3 id="monitor-cores-heading">Simulated cores</h3>
              <span>{SIMULATED_CORES} logical</span>
            </div>
            <div className="monitor__core-list">
              {cores.map((value, index) => (
                <div className="monitor__core" key={index}>
                  <span className="monitor__core-name">Core {index + 1}</span>
                  <div className="monitor__core-track">
                    <div
                      className="monitor__core-fill"
                      style={{ width: `${value}%`, '--core-level': value } as CSSProperties}
                    />
                  </div>
                  <span className="monitor__core-value">{Math.round(value)}%</span>
                </div>
              ))}
            </div>
          </section>

          <section className="monitor__card monitor__processes" aria-labelledby="monitor-process-heading">
            <div className="monitor__section-head">
              <h3 id="monitor-process-heading">Simulated processes</h3>
              <span>{processes.length} shown</span>
            </div>
            <div className="monitor__table" role="table" aria-label="Simulated processes">
              <div className="monitor__table-row monitor__table-row--head" role="row">
                <span role="columnheader">Process</span>
                <span role="columnheader">CPU</span>
                <span role="columnheader">Memory</span>
              </div>
              {processes.map((process) => (
                <div className="monitor__table-row" role="row" key={process.name}>
                  <span className="monitor__process-name" role="cell">
                    <span className="monitor__process-dot" aria-hidden="true" />
                    <span>
                      <strong>{process.name}</strong>
                      <small>{process.detail}</small>
                    </span>
                  </span>
                  <span role="cell">{process.cpu.toFixed(1)}%</span>
                  <span role="cell">{process.memory} MB</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="monitor__footer">
          <span>
            <Timer size={14} aria-hidden="true" /> Simulated uptime {formatUptime(uptimeSeconds)}
          </span>
          <span>
            <HardDrive size={14} aria-hidden="true" /> Sample {Math.max(1, tick + 1)} · 1 second interval
          </span>
        </div>
      </div>
    </div>
  );
}
