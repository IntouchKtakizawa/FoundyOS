import { Film, ListMusic, Music2, Pause, Play, SkipBack, SkipForward, Upload, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFileUrl, useLaunchFileId } from '../hooks/useAppState';
import { fileCategory, formatBytes, formatTime } from '../lib/fileKinds';
import { useOS } from '../store/useOS';
import type { FSNode } from '../types';

function isPlayable(node: FSNode): boolean {
  if (node.type !== 'file') return false;
  const category = fileCategory(node);
  return category === 'audio' || category === 'video';
}

export function Media() {
  const fs = useOS((state) => state.fs);
  const launchFileId = useLaunchFileId('media');
  const library = useMemo(
    () => Object.values(fs.nodes).filter(isPlayable).sort((a, b) => a.name.localeCompare(b.name)),
    [fs.nodes],
  );
  const [activeId, setActiveId] = useState<string | null>(launchFileId ?? library[0]?.id ?? null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [message, setMessage] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const mediaRef = useRef<HTMLMediaElement | null>(null);

  useEffect(() => {
    if (launchFileId && library.some((node) => node.id === launchFileId)) setActiveId(launchFileId);
  }, [launchFileId, library]);

  useEffect(() => {
    if (!activeId || library.some((node) => node.id === activeId)) return;
    setActiveId(library[0]?.id ?? null);
  }, [activeId, library]);

  const active = library.find((node) => node.id === activeId) ?? null;
  const activeIndex = library.findIndex((node) => node.id === activeId);
  const url = useFileUrl(active?.id ?? null);
  const isVideo = active ? fileCategory(active) === 'video' : false;

  useEffect(() => {
    setPlaying(false);
    setPosition(0);
    setDuration(0);
  }, [activeId]);

  useEffect(() => {
    if (mediaRef.current) mediaRef.current.volume = volume;
  }, [volume, activeId, url]);

  const togglePlay = async () => {
    const element = mediaRef.current;
    if (!element) return;
    try {
      if (element.paused) {
        await element.play();
        setPlaying(true);
      } else {
        element.pause();
        setPlaying(false);
      }
    } catch {
      setPlaying(false);
      setMessage('Your browser blocked playback. Press play on the player controls to start it.');
    }
  };

  const step = (delta: number) => {
    if (library.length === 0) return;
    const next = (Math.max(0, activeIndex) + delta + library.length) % library.length;
    setActiveId(library[next].id);
  };

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setMessage('');
    let uploaded = 0;
    const skipped: string[] = [];
    let failure: string | null = null;
    for (const file of Array.from(files)) {
      const playable = file.type.startsWith('audio/') || file.type.startsWith('video/') || /\.(mp3|wav|ogg|m4a|aac|flac|opus|mp4|webm|ogv|mov)$/i.test(file.name);
      if (!playable) {
        skipped.push(file.name);
        continue;
      }
      try {
        const node = await useOS.getState().fsUploadFile('music', file);
        uploaded += 1;
        setActiveId(node.id);
      } catch (error) {
        failure = error instanceof Error ? error.message : 'Upload failed.';
      }
    }
    setUploading(false);
    // Report everything that happened: a summary of what was added, every skipped file, and any failure.
    const parts: string[] = [];
    if (uploaded > 0) parts.push(`${uploaded} media file${uploaded === 1 ? '' : 's'} added to Music.`);
    if (skipped.length === 1) parts.push(`${skipped[0]} is not a supported audio or video file and was skipped.`);
    else if (skipped.length > 1) parts.push(`${skipped.length} files are not supported audio or video and were skipped: ${skipped.join(', ')}.`);
    if (failure) parts.push(failure);
    if (parts.length > 0) setMessage(parts.join(' '));
    if (fileInput.current) fileInput.current.value = '';
  };

  return (
    <div className="media-app app-surface" data-testid="media-app">
      <header className="app-header">
        <div>
          <h2><Music2 size={18} /> Foundy Media</h2>
          <p>{library.length} playable item{library.length === 1 ? '' : 's'} · local audio &amp; video</p>
        </div>
        <div>
          <input ref={fileInput} type="file" accept="audio/*,video/*" multiple hidden onChange={(event) => void upload(event.target.files)} data-testid="media-upload-input" />
          <button type="button" className="primary-button" onClick={() => fileInput.current?.click()} disabled={uploading} data-testid="media-upload"><Upload size={15} /> {uploading ? 'Adding…' : 'Add media'}</button>
        </div>
      </header>
      {message && <p className="app-message" role="status" data-testid="media-message">{message}</p>}

      {library.length === 0 ? (
        <div className="app-empty app-empty--center" data-testid="media-empty">
          <ListMusic size={42} />
          <h3>Your library is quiet</h3>
          <p>Add an MP3, WAV, OGG, MP4 or WebM file. Media plays it straight from local storage — nothing is uploaded anywhere.</p>
          <button type="button" className="primary-button" onClick={() => fileInput.current?.click()}><Upload size={15} /> Add media</button>
        </div>
      ) : (
        <div className="media__layout">
          <aside className="media__library" aria-label="Media library">
            <h3>Library</h3>
            {library.map((node) => (
              <button key={node.id} type="button" className={`media__item ${node.id === activeId ? 'is-active' : ''}`} onClick={() => setActiveId(node.id)} data-testid={`media-item-${node.id}`}>
                {fileCategory(node) === 'video' ? <Film size={17} /> : <Music2 size={17} />}
                <span><strong>{node.name}</strong><small>{fileCategory(node)} · {formatBytes(node.size ?? 0)}</small></span>
              </button>
            ))}
          </aside>

          <section className="media__player">
            <div className={`media__stage ${isVideo ? 'is-video' : ''}`}>
              {!active || !url ? (
                <div className="app-empty"><p>Select a track or video from the library.</p></div>
              ) : isVideo ? (
                <video
                  key={url}
                  ref={(element) => { mediaRef.current = element; }}
                  src={url}
                  controls
                  playsInline
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onEnded={() => { setPlaying(false); step(1); }}
                  onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
                  onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
                  data-testid="media-video"
                />
              ) : (
                <div className="media__audio-art">
                  <div className={`media__disc ${playing ? 'is-spinning' : ''}`}><Music2 size={46} /></div>
                  <strong>{active.name}</strong>
                  <small>{formatBytes(active.size ?? 0)} · {(active.mime ?? 'audio').replace('audio/', '').toUpperCase()}</small>
                  <audio
                    key={url}
                    ref={(element) => { mediaRef.current = element; }}
                    src={url}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onEnded={() => { setPlaying(false); step(1); }}
                    onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
                    onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
                    data-testid="media-audio"
                  />
                </div>
              )}
            </div>

            <div className="media__progress">
              <span data-testid="media-position">{formatTime(position)}</span>
              <input type="range" min="0" max={duration || 0} step="0.1" value={Math.min(position, duration || 0)} onChange={(event) => { const value = Number(event.target.value); if (mediaRef.current) mediaRef.current.currentTime = value; setPosition(value); }} aria-label="Seek" disabled={!active || !duration} />
              <span>{formatTime(duration)}</span>
            </div>

            <div className="media__controls">
              <button type="button" className="icon-button" onClick={() => step(-1)} aria-label="Previous" disabled={library.length < 2} data-testid="media-prev"><SkipBack size={18} /></button>
              <button type="button" className="media__play" onClick={() => void togglePlay()} aria-label={playing ? 'Pause' : 'Play'} data-testid="media-toggle">{playing ? <Pause size={22} /> : <Play size={22} />}</button>
              <button type="button" className="icon-button" onClick={() => step(1)} aria-label="Next" disabled={library.length < 2} data-testid="media-next"><SkipForward size={18} /></button>
              <label className="media__volume"><Volume2 size={16} /><input type="range" min="0" max="1" step="0.05" value={volume} onChange={(event) => setVolume(Number(event.target.value))} aria-label="Volume" /></label>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
