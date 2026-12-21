import { CheckCircle2, Circle, ListChecks, Plus, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useOS } from '../store/useOS';
import type { TaskItem, TaskPriority } from '../types';

type Filter = 'all' | 'active' | 'done';
type PriorityFilter = 'all' | TaskPriority;

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

const dateFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function formatDue(dueDate: string | null): string | null {
  if (!dueDate) return null;
  const date = new Date(`${dueDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dueDate;
  return dateFormatter.format(date);
}

function isOverdue(task: TaskItem): boolean {
  if (!task.dueDate || task.done) return false;
  const today = new Date();
  const local = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return task.dueDate < local;
}

function sortTasks(tasks: TaskItem[]): TaskItem[] {
  return [...tasks].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    if (a.priority !== b.priority) return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    return b.createdAt - a.createdAt;
  });
}

export function Tasks() {
  const tasks = useOS((state) => state.tasks);
  const addTask = useOS((state) => state.addTask);
  const toggleTask = useOS((state) => state.toggleTask);
  const deleteTask = useOS((state) => state.deleteTask);
  const clearCompletedTasks = useOS((state) => state.clearCompletedTasks);

  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState('General');
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const task of tasks) set.add(task.category);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const counts = useMemo(
    () => ({
      all: tasks.length,
      active: tasks.filter((task) => !task.done).length,
      done: tasks.filter((task) => task.done).length,
    }),
    [tasks],
  );

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return sortTasks(
      tasks.filter((task) => {
        if (filter === 'active' && task.done) return false;
        if (filter === 'done' && !task.done) return false;
        if (priorityFilter !== 'all' && task.priority !== priorityFilter) return false;
        if (categoryFilter !== 'all' && task.category !== categoryFilter) return false;
        if (needle && !`${task.title} ${task.category}`.toLowerCase().includes(needle)) return false;
        return true;
      }),
    );
  }, [tasks, filter, priorityFilter, categoryFilter, search]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    try {
      addTask({ title, priority, category, dueDate: dueDate || null });
      setTitle('');
      setPriority('medium');
      setCategory('General');
      setDueDate('');
      setError(null);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not add the task.');
    }
  };

  const handleClearCompleted = () => {
    clearCompletedTasks();
  };

  const hasFilters = search !== '' || filter !== 'all' || priorityFilter !== 'all' || categoryFilter !== 'all';

  return (
    <div className="tasks" data-testid="tasks-app">
      <header className="tasks__header">
        <div className="tasks__title">
          <span className="tasks__title-icon" aria-hidden="true">
            <ListChecks size={19} />
          </span>
          <div>
            <h2>Tasks</h2>
            <p>
              {counts.active} open · {counts.done} done · saved in this browser
            </p>
          </div>
        </div>
      </header>

      <form className="tasks__composer" onSubmit={submit} data-testid="tasks-composer">
        <label className="tasks__field tasks__field--title">
          <span className="sr-only">Task title</span>
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Add a task and press Enter…"
            maxLength={200}
            aria-label="Task title"
            data-testid="tasks-input"
          />
        </label>
        <label className="tasks__field">
          <span>Priority</span>
          <select
            value={priority}
            onChange={(event) => setPriority(event.target.value as TaskPriority)}
            aria-label="Priority"
            data-testid="tasks-priority"
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <label className="tasks__field">
          <span>Category</span>
          <input
            type="text"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            maxLength={40}
            placeholder="General"
            aria-label="Category"
            data-testid="tasks-category"
          />
        </label>
        <label className="tasks__field">
          <span>Due</span>
          <input
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
            aria-label="Due date"
            data-testid="tasks-due"
          />
        </label>
        <button type="submit" className="primary-button tasks__add" data-testid="tasks-add">
          <Plus size={16} aria-hidden="true" />
          <span>Add task</span>
        </button>
      </form>
      {error && (
        <div className="tasks__error" role="alert" data-testid="tasks-error">
          {error}
        </div>
      )}

      <div className="tasks__toolbar">
        <label className="tasks__search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search tasks"
            aria-label="Search tasks"
            data-testid="tasks-search"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} aria-label="Clear search">
              <X size={13} />
            </button>
          )}
        </label>
        <div className="tasks__filters" role="group" aria-label="Filter by status">
          {(['all', 'active', 'done'] as Filter[]).map((value) => (
            <button
              key={value}
              type="button"
              className={`tasks__filter ${filter === value ? 'is-active' : ''}`}
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              data-testid={`tasks-filter-${value}`}
            >
              {value === 'all' ? 'All' : value === 'active' ? 'Open' : 'Done'} ({counts[value]})
            </button>
          ))}
        </div>
        <select
          className="tasks__select"
          value={priorityFilter}
          onChange={(event) => setPriorityFilter(event.target.value as PriorityFilter)}
          aria-label="Filter by priority"
          data-testid="tasks-priority-filter"
        >
          <option value="all">Any priority</option>
          <option value="high">High priority</option>
          <option value="medium">Medium priority</option>
          <option value="low">Low priority</option>
        </select>
        <select
          className="tasks__select"
          value={categoryFilter}
          onChange={(event) => setCategoryFilter(event.target.value)}
          aria-label="Filter by category"
          data-testid="tasks-category-filter"
        >
          <option value="all">All categories</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="soft-button tasks__clear"
          onClick={handleClearCompleted}
          disabled={counts.done === 0}
          data-testid="tasks-clear-completed"
        >
          <Trash2 size={15} aria-hidden="true" />
          <span>Clear done</span>
        </button>
      </div>

      <div className="tasks__list" role="list" aria-label="Tasks" data-testid="tasks-list">
        {visible.length === 0 ? (
          <div className="tasks__empty" data-testid="tasks-empty">
            <span className="tasks__empty-icon" aria-hidden="true">
              <ListChecks size={30} />
            </span>
            <h3>{tasks.length === 0 ? 'No tasks yet' : 'No tasks match these filters'}</h3>
            <p>
              {tasks.length === 0
                ? 'Add a task above. Tasks are stored in this browser with your other FoundyOS data.'
                : 'Change the filters or clear the search to see more tasks.'}
            </p>
            {hasFilters && tasks.length > 0 && (
              <button
                type="button"
                className="soft-button"
                onClick={() => {
                  setSearch('');
                  setFilter('all');
                  setPriorityFilter('all');
                  setCategoryFilter('all');
                }}
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          visible.map((task) => {
            const overdue = isOverdue(task);
            const dueLabel = formatDue(task.dueDate);
            return (
              <div
                key={task.id}
                className={`task-row ${task.done ? 'is-done' : ''}`}
                role="listitem"
                data-testid={`task-${task.title}`}
              >
                <button
                  type="button"
                  className="task-row__toggle"
                  onClick={() => toggleTask(task.id)}
                  aria-label={task.done ? `Mark "${task.title}" as open` : `Mark "${task.title}" as done`}
                  aria-pressed={task.done}
                  data-testid={`task-toggle-${task.title}`}
                >
                  {task.done ? <CheckCircle2 size={20} aria-hidden="true" /> : <Circle size={20} aria-hidden="true" />}
                </button>
                <div className="task-row__main">
                  <strong className="task-row__title">{task.title}</strong>
                  <div className="task-row__meta">
                    <span className={`task-priority task-priority--${task.priority}`}>{task.priority}</span>
                    <span className="task-row__category">{task.category}</span>
                    {dueLabel && (
                      <span className={`task-row__due ${overdue ? 'is-overdue' : ''}`}>
                        {overdue ? 'Overdue · ' : 'Due '}
                        {dueLabel}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="task-row__delete"
                  onClick={() => deleteTask(task.id)}
                  aria-label={`Delete "${task.title}"`}
                  title="Delete task"
                  data-testid={`task-delete-${task.title}`}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
