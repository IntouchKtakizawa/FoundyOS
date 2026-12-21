import { Circle, Download, Eraser, Eye, EyeOff, Layers, Minus, PaintBucket, Paintbrush, Plus, Redo2, Save, Square, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { downloadBlob } from '../hooks/useAppState';
import { useOS } from '../store/useOS';

type Tool = 'brush' | 'eraser' | 'line' | 'rect' | 'ellipse' | 'fill';
interface Layer {
  id: string;
  name: string;
  visible: boolean;
}
interface Snapshot {
  layerId: string;
  data: ImageData;
}

const WIDTH = 960;
const HEIGHT = 600;
const TOOLS: Array<{ id: Tool; label: string; icon: typeof Paintbrush }> = [
  { id: 'brush', label: 'Brush', icon: Paintbrush },
  { id: 'eraser', label: 'Eraser', icon: Eraser },
  { id: 'line', label: 'Line', icon: Minus },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'ellipse', label: 'Ellipse', icon: Circle },
  { id: 'fill', label: 'Fill bucket', icon: PaintBucket },
];

const makeLayer = (index: number): Layer => ({ id: `layer-${Date.now().toString(36)}-${index}`, name: `Layer ${index}`, visible: true });

function makeCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  return canvas;
}

export function Paint() {
  const [layers, setLayers] = useState<Layer[]>(() => [{ id: 'layer-base', name: 'Background', visible: true }]);
  const [activeLayerId, setActiveLayerId] = useState('layer-base');
  const [tool, setTool] = useState<Tool>('brush');
  const [color, setColor] = useState('#7c3aed');
  const [size, setSize] = useState(10);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [message, setMessage] = useState('');

  const displayRef = useRef<HTMLCanvasElement | null>(null);
  const layerCanvases = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const undoStack = useRef<Snapshot[]>([]);
  const redoStack = useRef<Snapshot[]>([]);
  const drawing = useRef<{ startX: number; startY: number; snapshot: ImageData | null; lastX: number; lastY: number } | null>(null);
  const layersRef = useRef(layers);
  layersRef.current = layers;

  const ensureLayer = useCallback((id: string) => {
    let canvas = layerCanvases.current.get(id);
    if (!canvas) {
      canvas = makeCanvas();
      layerCanvases.current.set(id, canvas);
    }
    return canvas;
  }, []);

  const composite = useCallback(() => {
    const display = displayRef.current;
    if (!display) return;
    const context = display.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, WIDTH, HEIGHT);
    for (const layer of layersRef.current) {
      if (!layer.visible) continue;
      context.drawImage(ensureLayer(layer.id), 0, 0);
    }
  }, [ensureLayer]);

  useEffect(() => {
    layers.forEach((layer) => ensureLayer(layer.id));
    composite();
  }, [layers, ensureLayer, composite]);

  const syncHistoryCounts = () => {
    setUndoCount(undoStack.current.length);
    setRedoCount(redoStack.current.length);
  };

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * HEIGHT,
    };
  };

  const activeContext = () => ensureLayer(activeLayerId).getContext('2d', { willReadFrequently: true });

  const pushUndo = (snapshot: ImageData) => {
    undoStack.current.push({ layerId: activeLayerId, data: snapshot });
    if (undoStack.current.length > 25) undoStack.current.shift();
    redoStack.current = [];
    syncHistoryCounts();
  };

  const floodFill = (x: number, y: number) => {
    const context = activeContext();
    if (!context) return;
    const px = Math.max(0, Math.min(WIDTH - 1, Math.round(x)));
    const py = Math.max(0, Math.min(HEIGHT - 1, Math.round(y)));
    const before = context.getImageData(0, 0, WIDTH, HEIGHT);
    const target = [before.data[(py * WIDTH + px) * 4], before.data[(py * WIDTH + px) * 4 + 1], before.data[(py * WIDTH + px) * 4 + 2], before.data[(py * WIDTH + px) * 4 + 3]];
    const hex = color.replace('#', '');
    const fill = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 255];
    if (target.every((value, index) => value === fill[index])) return;
    const data = new ImageData(new Uint8ClampedArray(before.data), WIDTH, HEIGHT);
    const matches = (offset: number) => data.data[offset] === target[0] && data.data[offset + 1] === target[1] && data.data[offset + 2] === target[2] && data.data[offset + 3] === target[3];
    const stack: Array<[number, number]> = [[px, py]];
    let guard = 0;
    while (stack.length > 0 && guard < WIDTH * HEIGHT) {
      guard += 1;
      const [cx, cy] = stack.pop() as [number, number];
      if (cx < 0 || cy < 0 || cx >= WIDTH || cy >= HEIGHT) continue;
      const offset = (cy * WIDTH + cx) * 4;
      if (!matches(offset)) continue;
      data.data[offset] = fill[0]; data.data[offset + 1] = fill[1]; data.data[offset + 2] = fill[2]; data.data[offset + 3] = fill[3];
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
    pushUndo(before);
    context.putImageData(data, 0, 0);
    composite();
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const { x, y } = pointFromEvent(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === 'fill') {
      floodFill(x, y);
      return;
    }
    const context = activeContext();
    if (!context) return;
    const snapshot = context.getImageData(0, 0, WIDTH, HEIGHT);
    drawing.current = { startX: x, startY: y, snapshot, lastX: x, lastY: y };
    if (tool === 'brush' || tool === 'eraser') {
      context.save();
      context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      context.strokeStyle = color;
      context.fillStyle = color;
      context.lineWidth = size;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      context.arc(x, y, size / 2, 0, Math.PI * 2);
      context.fill();
      context.restore();
      composite();
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const session = drawing.current;
    if (!session) return;
    const { x, y } = pointFromEvent(event);
    const context = activeContext();
    if (!context) return;
    if (tool === 'brush' || tool === 'eraser') {
      context.save();
      context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      context.strokeStyle = color;
      context.lineWidth = size;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      context.moveTo(session.lastX, session.lastY);
      context.lineTo(x, y);
      context.stroke();
      context.restore();
      session.lastX = x;
      session.lastY = y;
      composite();
      return;
    }
    if (session.snapshot) context.putImageData(session.snapshot, 0, 0);
    context.save();
    context.strokeStyle = color;
    context.lineWidth = size;
    context.lineCap = 'round';
    context.beginPath();
    if (tool === 'line') {
      context.moveTo(session.startX, session.startY);
      context.lineTo(x, y);
    } else if (tool === 'rect') {
      context.rect(session.startX, session.startY, x - session.startX, y - session.startY);
    } else {
      context.ellipse((session.startX + x) / 2, (session.startY + y) / 2, Math.abs(x - session.startX) / 2, Math.abs(y - session.startY) / 2, 0, 0, Math.PI * 2);
    }
    context.stroke();
    context.restore();
    composite();
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const session = drawing.current;
    if (!session) return;
    drawing.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    // Shape tools restore the layer for previewing; bake the current composite into the active layer.
    if (session.snapshot && (tool === 'line' || tool === 'rect' || tool === 'ellipse')) {
      const layerCanvas = ensureLayer(activeLayerId);
      const context = layerCanvas.getContext('2d');
      const display = displayRef.current;
      if (context && display) {
        context.clearRect(0, 0, WIDTH, HEIGHT);
        // Re-render without relying on the mouse position: capture what the composite currently shows minus other layers is costly,
        // so simply restore the pre-shape snapshot and replay the shape using the last pointer position.
        context.putImageData(session.snapshot, 0, 0);
        context.save();
        context.strokeStyle = color;
        context.lineWidth = size;
        context.lineCap = 'round';
        context.beginPath();
        if (tool === 'line') {
          context.moveTo(session.startX, session.startY);
          context.lineTo(session.lastX, session.lastY);
        } else if (tool === 'rect') {
          context.rect(session.startX, session.startY, session.lastX - session.startX, session.lastY - session.startY);
        } else {
          context.ellipse((session.startX + session.lastX) / 2, (session.startY + session.lastY) / 2, Math.abs(session.lastX - session.startX) / 2, Math.abs(session.lastY - session.startY) / 2, 0, 0, Math.PI * 2);
        }
        context.stroke();
        context.restore();
      }
    }
    if (session.snapshot) pushUndo(session.snapshot);
    composite();
  };

  const undo = () => {
    const snapshot = undoStack.current.pop();
    if (!snapshot) return;
    const context = ensureLayer(snapshot.layerId).getContext('2d');
    if (!context) return;
    redoStack.current.push({ layerId: snapshot.layerId, data: context.getImageData(0, 0, WIDTH, HEIGHT) });
    context.putImageData(snapshot.data, 0, 0);
    syncHistoryCounts();
    composite();
  };

  const redo = () => {
    const snapshot = redoStack.current.pop();
    if (!snapshot) return;
    const context = ensureLayer(snapshot.layerId).getContext('2d');
    if (!context) return;
    undoStack.current.push({ layerId: snapshot.layerId, data: context.getImageData(0, 0, WIDTH, HEIGHT) });
    context.putImageData(snapshot.data, 0, 0);
    syncHistoryCounts();
    composite();
  };

  const clearLayer = () => {
    const context = activeContext();
    if (!context) return;
    pushUndo(context.getImageData(0, 0, WIDTH, HEIGHT));
    context.clearRect(0, 0, WIDTH, HEIGHT);
    composite();
    setMessage('Cleared the active layer. Undo is available.');
  };

  const addLayer = () => {
    if (layers.length >= 4) {
      setMessage('Paint supports up to four layers.');
      return;
    }
    const layer = makeLayer(layers.length + 1);
    setLayers((previous) => [...previous, layer]);
    setActiveLayerId(layer.id);
    setMessage(`${layer.name} added.`);
  };

  const removeLayer = (id: string) => {
    if (layers.length === 1) {
      setMessage('Keep at least one layer.');
      return;
    }
    layerCanvases.current.delete(id);
    const next = layers.filter((layer) => layer.id !== id);
    setLayers(next);
    if (activeLayerId === id) setActiveLayerId(next[next.length - 1].id);
    undoStack.current = undoStack.current.filter((entry) => entry.layerId !== id);
    redoStack.current = redoStack.current.filter((entry) => entry.layerId !== id);
    syncHistoryCounts();
    setMessage('Layer removed.');
  };

  const toggleLayer = (id: string) => setLayers((previous) => previous.map((layer) => layer.id === id ? { ...layer, visible: !layer.visible } : layer));

  const exportPng = async (saveToFiles: boolean) => {
    const display = displayRef.current;
    if (!display) return;
    const blob = await new Promise<Blob | null>((resolve) => display.toBlob(resolve, 'image/png'));
    if (!blob) return;
    if (!saveToFiles) {
      downloadBlob(blob, `foundy-painting-${new Date().toISOString().slice(0, 10)}.png`);
      return;
    }
    try {
      const file = new File([blob], `painting-${Date.now().toString(36)}.png`, { type: 'image/png' });
      const node = await useOS.getState().fsUploadFile('pictures', file);
      useOS.getState().notify({ title: 'Painting saved', body: `"${node.name}" was saved to Pictures. Open it in Foundy Photos.`, appId: 'paint' });
      setMessage(`Saved ${node.name} to Pictures.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save painting.');
    }
  };

  const checker = useMemo(() => ({ backgroundImage: 'linear-gradient(45deg, rgba(148,163,184,0.25) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.25) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.25) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.25) 75%)', backgroundSize: '24px 24px', backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0' }), []);

  return (
    <div className="paint-app app-surface" data-testid="paint-app">
      <div className="paint__toolbar" role="toolbar" aria-label="Paint tools">
        <div className="paint__tools">
          {TOOLS.map((entry) => {
            const Icon = entry.icon;
            return (
              <button key={entry.id} type="button" className={`paint__tool ${tool === entry.id ? 'is-active' : ''}`} onClick={() => setTool(entry.id)} aria-label={entry.label} aria-pressed={tool === entry.id} title={entry.label} data-testid={`paint-tool-${entry.id}`}>
                <Icon size={17} />
              </button>
            );
          })}
        </div>
        <label className="paint__color" title="Brush colour">
          <input type="color" value={color} onChange={(event) => setColor(event.target.value)} aria-label="Brush colour" data-testid="paint-color" />
          <span>{color}</span>
        </label>
        <label className="paint__size" title="Brush size">
          <span>Size {size}px</span>
          <input type="range" min="1" max="64" value={size} onChange={(event) => setSize(Number(event.target.value))} aria-label="Brush size" data-testid="paint-size" />
        </label>
        <span className="toolbar-divider" />
        <button type="button" className="soft-button" onClick={undo} disabled={undoCount === 0} data-testid="paint-undo"><Undo2 size={15} /> Undo</button>
        <button type="button" className="soft-button" onClick={redo} disabled={redoCount === 0} data-testid="paint-redo"><Redo2 size={15} /> Redo</button>
        <button type="button" className="soft-button" onClick={clearLayer} data-testid="paint-clear"><Trash2 size={15} /> Clear layer</button>
        <span className="toolbar-divider" />
        <button type="button" className="soft-button" onClick={() => void exportPng(false)} data-testid="paint-download"><Download size={15} /> Download PNG</button>
        <button type="button" className="primary-button" onClick={() => void exportPng(true)} data-testid="paint-save"><Save size={15} /> Save to Pictures</button>
      </div>
      {message && <p className="app-message" role="status" data-testid="paint-message">{message}</p>}

      <div className="paint__layout">
        <div className="paint__stage-wrap">
          <div className="paint__stage" style={checker}>
            <canvas
              ref={displayRef}
              width={WIDTH}
              height={HEIGHT}
              className="paint__canvas"
              style={{ cursor: tool === 'eraser' ? 'cell' : tool === 'fill' ? 'copy' : 'crosshair' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              aria-label="Paint canvas"
              data-testid="paint-canvas"
            />
          </div>
          <p className="paint__hint">Tip: draw with the brush, switch tools for shapes or fill, and use layers to keep parts separate. Up to 4 layers, 25 undo steps.</p>
        </div>
        <aside className="paint__layers" aria-label="Layers">
          <div className="paint__layers-head">
            <h3><Layers size={15} /> Layers</h3>
            <button type="button" className="icon-button" onClick={addLayer} aria-label="Add layer" title="Add layer" data-testid="paint-layer-add"><Plus size={16} /></button>
          </div>
          {[...layers].reverse().map((layer) => (
            <div key={layer.id} className={`paint__layer ${layer.id === activeLayerId ? 'is-active' : ''}`} data-testid={`paint-layer-${layer.id}`}>
              <button type="button" className="paint__layer-select" onClick={() => setActiveLayerId(layer.id)} aria-pressed={layer.id === activeLayerId}>
                <span className="paint__layer-swatch" style={{ background: layer.id === activeLayerId ? color : 'transparent' }} />
                <strong>{layer.name}</strong>
              </button>
              <button type="button" className="icon-button" onClick={() => toggleLayer(layer.id)} aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`} title={layer.visible ? 'Hide layer' : 'Show layer'}>
                {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
              <button type="button" className="icon-button icon-button--danger" onClick={() => removeLayer(layer.id)} aria-label={`Delete ${layer.name}`} disabled={layers.length === 1}><Trash2 size={14} /></button>
            </div>
          ))}
          <p className="paint__layer-note">Drawings stay in memory until you save. “Save to Pictures” stores a PNG in your filesystem.</p>
        </aside>
      </div>
    </div>
  );
}
