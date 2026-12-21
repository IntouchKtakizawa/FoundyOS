import { Bell, CalendarDays, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useAppState } from '../hooks/useAppState';
import { useOS } from '../store/useOS';

interface EventItem {
  id: string;
  title: string;
  date: string;
  time: string;
  notes: string;
  reminder: boolean;
}
interface CalendarData {
  events: EventItem[];
}

const DEFAULT_DATA: CalendarData = {
  events: [
    { id: 'event-welcome', title: 'Welcome to Foundy Calendar', date: new Date().toISOString().slice(0, 10), time: '09:00', notes: 'Click a day to see its events, or add your own below.', reminder: false },
  ],
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const makeId = () => `event-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function Calendar() {
  const [data, setData] = useAppState<CalendarData>('calendar', DEFAULT_DATA);
  const [cursor, setCursor] = useState(() => new Date());
  const [selected, setSelected] = useState(() => iso(new Date()));
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('12:00');
  const [notes, setNotes] = useState('');
  const [reminder, setReminder] = useState(true);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const startOffset = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<{ date: Date | null; key: string }> = [];
  for (let index = 0; index < startOffset; index += 1) cells.push({ date: null, key: `lead-${index}` });
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month, day);
    cells.push({ date, key: iso(date) });
  }
  while (cells.length % 7 !== 0) cells.push({ date: null, key: `tail-${cells.length}` });

  const todayIso = iso(new Date());
  const byDay = useMemo(() => {
    const map = new Map<string, EventItem[]>();
    for (const event of data.events) map.set(event.date, [...(map.get(event.date) ?? []), event].sort((a, b) => a.time.localeCompare(b.time)));
    return map;
  }, [data.events]);

  const monthLabel = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const dayEvents = byDay.get(selected) ?? [];
  const upcoming = data.events
    .filter((event) => event.date >= todayIso)
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
    .slice(0, 6);

  const shift = (delta: number) => setCursor(new Date(year, month + delta, 1));

  const addEvent = (event: FormEvent) => {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const entry: EventItem = { id: makeId(), title: clean, date: selected, time: time || '12:00', notes: notes.trim(), reminder };
    setData((previous) => ({ events: [...previous.events, entry] }));
    setTitle('');
    setNotes('');
    if (reminder) {
      useOS.getState().notify({
        title: 'Event added',
        body: `“${clean}” is scheduled for ${selected} at ${time || '12:00'}. Reminders appear inside FoundyOS only.`,
        appId: 'calendar',
      });
    }
  };

  const removeEvent = (id: string) => setData((previous) => ({ events: previous.events.filter((event) => event.id !== id) }));

  return (
    <div className="calendar-app app-surface" data-testid="calendar-app">
      <header className="app-header">
        <div>
          <h2><CalendarDays size={18} /> {monthLabel}</h2>
          <p>{data.events.length} event{data.events.length === 1 ? '' : 's'} saved locally</p>
        </div>
        <div className="calendar__nav">
          <button type="button" className="icon-button" onClick={() => shift(-1)} aria-label="Previous month" data-testid="calendar-prev"><ChevronLeft size={16} /></button>
          <button type="button" className="soft-button" onClick={() => setCursor(new Date())} data-testid="calendar-today">Today</button>
          <button type="button" className="icon-button" onClick={() => shift(1)} aria-label="Next month" data-testid="calendar-next"><ChevronRight size={16} /></button>
        </div>
      </header>

      <div className="calendar__grid-wrap">
        <div className="calendar__weekdays">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}</div>
        <div className="calendar__grid" role="grid" aria-label={`${monthLabel} calendar`}>
          {cells.map((cell) => {
            if (!cell.date) return <span className="calendar__day calendar__day--empty" key={cell.key} aria-hidden="true" />;
            const dateKey = iso(cell.date);
            const count = byDay.get(dateKey)?.length ?? 0;
            const isToday = dateKey === todayIso;
            const isSelected = dateKey === selected;
            return (
              <button
                key={cell.key}
                type="button"
                className={`calendar__day ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                onClick={() => setSelected(dateKey)}
                aria-label={`${cell.date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}${count ? `, ${count} event${count === 1 ? '' : 's'}` : ''}`}
                aria-pressed={isSelected}
                data-testid={`calendar-day-${dateKey}`}
              >
                <span>{cell.date.getDate()}</span>
                {count > 0 && <em className="calendar__badge">{count}</em>}
              </button>
            );
          })}
        </div>
      </div>

      <section className="calendar__side">
        <div className="calendar__day-head">
          <h3>{new Date(`${selected}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h3>
          <small>{dayEvents.length === 0 ? 'No events' : `${dayEvents.length} event${dayEvents.length === 1 ? '' : 's'}`}</small>
        </div>

        <form className="calendar__form" onSubmit={addEvent}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Event title" aria-label="Event title" data-testid="calendar-title" />
          <div className="calendar__row">
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Event time" data-testid="calendar-time" />
            <label className="toggle-label">
              <input type="checkbox" checked={reminder} onChange={(e) => setReminder(e.target.checked)} data-testid="calendar-reminder" />
              <Bell size={13} /> Notify me
            </label>
          </div>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" aria-label="Event notes" rows={2} data-testid="calendar-notes" />
          <button type="submit" className="primary-button" disabled={!title.trim()} data-testid="calendar-add"><Plus size={15} /> Add event</button>
        </form>

        <div className="calendar__events" role="list">
          {dayEvents.length === 0 && <p className="app-empty">Nothing scheduled. Add an event for this day.</p>}
          {dayEvents.map((event) => (
            <div className="calendar__event" role="listitem" key={event.id} data-testid={`calendar-event-${event.id}`}>
              <div>
                <strong>{event.title}</strong>
                <small>{event.time}{event.reminder ? ' · reminder on' : ''}</small>
                {event.notes && <p>{event.notes}</p>}
              </div>
              <button type="button" className="icon-button icon-button--danger" onClick={() => removeEvent(event.id)} aria-label={`Delete ${event.title}`} data-testid={`calendar-delete-${event.id}`}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>

        {upcoming.length > 0 && (
          <div className="calendar__upcoming">
            <h4>Coming up</h4>
            {upcoming.map((event) => (
              <button key={event.id} type="button" className="calendar__upnext" onClick={() => { setSelected(event.date); setCursor(new Date(`${event.date}T12:00:00`)); }}>
                <span>{event.time}</span>
                <strong>{event.title}</strong>
                <small>{new Date(`${event.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
