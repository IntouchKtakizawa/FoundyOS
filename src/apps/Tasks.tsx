import { Check, ListChecks, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useAppState } from '../hooks/useAppState';

type Priority = 'low' | 'medium' | 'high';
interface Task {
  id: string;
  title: string;
  note: string;
  priority: Priority;
  due: string;
  done: boolean;
  createdAt: number;
}
interface TasksData {
  tasks: Task[];
}

const DEFAULT_DATA: TasksData = {
  tasks: [
    { id: 'task-welcome', title: 'Explore FoundyOS', note: 'Try Notes, Paint and the Terminal', priority: 'medium', due: '', done: false, createdAt: Date.now() - 2000 },
    { id: 'task-backup', title: 'Create a backup', note: 'Settings → Backup & recovery', priority: 'high', due: '', done: false, createdAt: Date.now() - 1000 },
  ],
};

const PRIORITY_WEIGHT: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
const makeId = () => `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function Tasks() {
  const [data, setData] = useAppState<TasksData>('tasks', DEFAULT_DATA);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [due, setDue] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [query, setQuery] = useState('');

  const addTask = (event: FormEvent) => {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const task: Task = { id: makeId(), title: clean, note: '', priority, due, done: false, createdAt: Date.now() };
    setData((previous) => ({ tasks: [task, ...previous.tasks] }));
    setTitle('');
    setDue('');
  };

  const toggle = (id: string) => setData((prev) => ({ tasks: prev.tasks.map((task) => task.id === id ? { ...task, done: !task.done } : task) }));
  const remove = (id: string) => setData((prev) => ({ tasks: prev.tasks.filter((task) => task.id !== id) }));
  const clearCompleted = () => setData((prev) => ({ tasks: prev.tasks.filter((task) => !task.done) }));
  const today = new Date().toISOString().slice(0, 10);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return data.tasks
      .filter((task) => filter === 'all' || (filter === 'active' ? !task.done : task.done))
      .filter((task) => !needle || task.title.toLowerCase().includes(needle))
      .sort((a, b) => Number(a.done) - Number(b.done) || PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority] || (a.due || '9999').localeCompare(b.due || '9999') || b.createdAt - a.createdAt);
  }, [data.tasks, filter, query]);

  const remaining = data.tasks.filter((task) => !task.done).length;
  const completed = data.tasks.length - remaining;

  return (
    <div className="tasks-app app-surface" data-testid="tasks-app">
      <header className="app-header">
        <div>
          <h2><ListChecks size={18} /> Foundy Tasks</h2>
          <p>{remaining} open · {completed} completed</p>
        </div>
        <button type="button" className="soft-button" onClick={clearCompleted} disabled={completed === 0} data-testid="tasks-clear-completed">Clear completed</button>
      </header>

      <form className="tasks__composer" onSubmit={addTask}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" aria-label="New task" data-testid="tasks-input" />
        <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} aria-label="Priority" data-testid="tasks-priority">
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" data-testid="tasks-due" />
        <button type="submit" className="primary-button" disabled={!title.trim()} data-testid="tasks-add"><Plus size={15} /> Add</button>
      </form>

      <div className="tasks__filters">
        <div className="segmented" role="group" aria-label="Filter tasks">
          {(['all', 'active', 'completed'] as const).map((value) => (
            <button key={value} type="button" className={filter === value ? 'is-active' : ''} onClick={() => setFilter(value)} data-testid={`tasks-filter-${value}`}>
              {value === 'all' ? 'All' : value === 'active' ? 'Active' : 'Completed'}
            </button>
          ))}
        </div>
        <input className="tasks__search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" data-testid="tasks-search" />
      </div>

      <div className="tasks__list" role="list">
        {visible.length === 0 && (
          <div className="app-empty app-empty--center">
            <ListChecks size={32} />
            <h3>{data.tasks.length === 0 ? 'Nothing on your list' : 'No tasks match this view'}</h3>
            <p>Add a task above with a priority and optional due date.</p>
          </div>
        )}
        {visible.map((task) => (
          <div key={task.id} role="listitem" className={`tasks__item ${task.done ? 'is-done' : ''}`} data-testid={`tasks-item-${task.id}`}>
            <button type="button" className="tasks__check" onClick={() => toggle(task.id)} aria-label={task.done ? `Mark ${task.title} as active` : `Complete ${task.title}`} aria-pressed={task.done} data-testid={`tasks-toggle-${task.id}`}>
              {task.done && <Check size={14} />}
            </button>
            <div className="tasks__text">
              <strong>{task.title}</strong>
              <span>
                <em className={`priority priority--${task.priority}`}>{task.priority}</em>
                {task.due && <small className={!task.done && task.due < today ? 'is-overdue' : ''}>{task.due < today && !task.done ? 'Overdue · ' : 'Due '}{task.due}</small>}
              </span>
            </div>
            <button type="button" className="icon-button icon-button--danger" onClick={() => remove(task.id)} aria-label={`Delete ${task.title}`} title="Delete task" data-testid={`tasks-delete-${task.id}`}><Trash2 size={15} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
