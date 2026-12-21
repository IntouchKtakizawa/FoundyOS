import { ChevronLeft, ChevronRight, Image as ImageIcon, Pause, Play, Trash2, Upload, Wallpaper } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { downloadBlob, useFileUrl } from '../hooks/useAppState';
import { putBlob } from '../lib/blobStore';
import { categoryLabel, formatBytes } from '../lib/fileKinds';
import { useOS } from '../store/useOS';
import type { FSNode } from '../types';

function imageNodes(nodes: Record<string, FSNode>): FSNode[] {
  return Object.values(nodes)
    .filter((node) => node.type === 'file' && (node.mime?.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(node.name)))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
}

function Thumb({ node, onOpen }: { node: FSNode; onOpen: () => void }) {
  const url = useFileUrl(node.id);
  return (
    <button type="button" className="photos__thumb" onClick={onOpen} data-testid={`photos-item-${node.id}`} title={`Open ${node.name}`}>
      <span className="photos__thumb-image">
        {url ? <img src={url} alt={node.name} loading="lazy" /> : <ImageIcon size={26} aria-hidden="true" />}
      </span>
      <strong>{node.name}</strong>
      <small>{formatBytes(node.size ?? new Blob([node.content]).size)}</small>
    </button>
  );
}

export function Photos() {
  const fs = useOS((state) => state.fs);
  const notify = useOS((state) => state.notify);
  const updatePreferences = useOS((state) => state.updatePreferences);
  const images = useMemo(() => imageNodes(fs.nodes), [fs.nodes]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [slideshow, setSlideshow] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const activeIndex = images.findIndex((node) => node.id === activeId);
  const active = activeIndex >= 0 ? images[activeIndex] : null;
  const activeUrl = useFileUrl(active?.id ?? null);

  useEffect(() => {
    if (!slideshow || images.length < 2) return;
    const timer = window.setInterval(() => {
      setActiveId((current) => {
        const index = images.findIndex((node) => node.id === current);
        return images[(index + 1 + images.length) % images.length]?.id ?? null;
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [slideshow, images]);

  useEffect(() => {
    if (activeId && !images.some((node) => node.id === activeId)) setActiveId(null);
  }, [images, activeId]);

  const step = (delta: number) => {
    if (images.length === 0) return;
    const next = activeIndex < 0 ? 0 : (activeIndex + delta + images.length) % images.length;
    setActiveId(images[next].id);
  };

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setMessage('');
    let uploaded = 0;
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(file.name)) {
        setMessage(`${file.name} is not an image and was skipped.`);
        continue;
      }
      try {
        await useOS.getState().fsUploadFile('pictures', file);
        uploaded += 1;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Upload failed.');
      }
    }
    setUploading(false);
    if (uploaded > 0) {
      setMessage(`${uploaded} image${uploaded === 1 ? '' : 's'} added to Pictures.`);
      notify({ title: 'Photos added', body: `${uploaded} new image${uploaded === 1 ? '' : 's'} saved in Pictures.`, appId: 'photos' });
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  const setAsWallpaper = async () => {
    if (!activeUrl || !active) return;
    try {
      const blob = await fetch(activeUrl).then((response) => response.blob());
      const stored = await putBlob('custom-wallpaper', blob);
      if (!stored) throw new Error('Browser blob storage is unavailable.');
      updatePreferences({ customWallpaper: true, customWallpaperName: active.name, wallpaperFit: 'cover' });
      notify({ title: 'Wallpaper updated', body: `“${active.name}” is now your desktop wallpaper.`, appId: 'photos' });
      setMessage('Wallpaper updated. You can change the fit in Settings → Appearance.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not set wallpaper.');
    }
  };

  const download = async () => {
    if (!activeUrl || !active) return;
    const blob = await fetch(activeUrl).then((response) => response.blob());
    downloadBlob(blob, active.name);
  };

  const removeActive = () => {
    if (!active) return;
    const next = images[activeIndex + 1] ?? images[activeIndex - 1] ?? null;
    useOS.getState().fsDeleteNode(active.id);
    setActiveId(next?.id ?? null);
    setMessage(`“${active.name}” was moved to the Recycle Bin.`);
  };

  return (
    <div className="photos-app app-surface" data-testid="photos-app">
      <header className="app-header">
        <div>
          <h2><ImageIcon size={18} /> Foundy Photos</h2>
          <p>{images.length} image{images.length === 1 ? '' : 's'} in your files · stored on this device</p>
        </div>
        <div className="photos__actions">
          <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(event) => void upload(event.target.files)} data-testid="photos-upload-input" />
          <button type="button" className="primary-button" onClick={() => fileInput.current?.click()} disabled={uploading} data-testid="photos-upload"><Upload size={15} /> {uploading ? 'Adding…' : 'Add images'}</button>
          <button type="button" className="soft-button" onClick={() => { setSlideshow((value) => !value); if (!activeId && images[0]) setActiveId(images[0].id); }} disabled={images.length === 0} data-testid="photos-slideshow">
            {slideshow ? <Pause size={14} /> : <Play size={14} />} {slideshow ? 'Pause slideshow' : 'Slideshow'}
          </button>
        </div>
      </header>
      {message && <p className="app-message" role="status" data-testid="photos-message">{message}</p>}

      {images.length === 0 ? (
        <div className="app-empty app-empty--center" data-testid="photos-empty">
          <ImageIcon size={42} />
          <h3>No photos yet</h3>
          <p>Add PNG, JPEG, GIF, WebP or SVG images. They are stored in Pictures and in FoundyOS’s local blob storage. You can also draw one in Foundy Paint and save it to Pictures.</p>
          <div className="app-empty__actions">
            <button type="button" className="primary-button" onClick={() => fileInput.current?.click()}><Upload size={15} /> Add images</button>
            <button type="button" className="soft-button" onClick={() => useOS.getState().openApp('paint')}>Open Foundy Paint</button>
          </div>
        </div>
      ) : (
        <div className="photos__grid" data-testid="photos-grid">
          {images.map((node) => <Thumb key={node.id} node={node} onOpen={() => { setActiveId(node.id); setSlideshow(false); }} />)}
        </div>
      )}

      {active && (
        <div className="photos__viewer" role="dialog" aria-label={`Viewing ${active.name}`} data-testid="photos-viewer">
          <div className="photos__viewer-bar">
            <div>
              <strong>{active.name}</strong>
              <small>{categoryLabel(active)} · {formatBytes(active.size ?? 0)} · {activeIndex + 1} of {images.length}</small>
            </div>
            <div className="photos__viewer-actions">
              <button type="button" className="soft-button" onClick={() => void setAsWallpaper()} data-testid="photos-set-wallpaper"><Wallpaper size={14} /> Set as wallpaper</button>
              <button type="button" className="soft-button" onClick={() => void download()} data-testid="photos-download">Download</button>
              <button type="button" className="soft-button soft-button--danger" onClick={removeActive} data-testid="photos-delete"><Trash2 size={14} /> Move to Recycle Bin</button>
              <button type="button" className="icon-button" onClick={() => { setActiveId(null); setSlideshow(false); }} aria-label="Close viewer" data-testid="photos-close">✕</button>
            </div>
          </div>
          <div className="photos__stage">
            <button type="button" className="photos__nav photos__nav--prev" onClick={() => step(-1)} aria-label="Previous image" disabled={images.length < 2} data-testid="photos-prev"><ChevronLeft size={24} /></button>
            {activeUrl ? <img src={activeUrl} alt={active.name} data-testid="photos-large" /> : <span className="photos__loading">Loading image…</span>}
            <button type="button" className="photos__nav photos__nav--next" onClick={() => step(1)} aria-label="Next image" disabled={images.length < 2} data-testid="photos-next"><ChevronRight size={24} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
