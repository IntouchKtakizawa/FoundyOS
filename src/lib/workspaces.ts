import type { WorkspaceId } from '../types';

export interface WorkspaceDefinition {
  id: WorkspaceId;
  index: number;
  name: string;
}

export const WORKSPACES: readonly WorkspaceDefinition[] = [
  { id: 'workspace-1', index: 1, name: 'Workspace 1' },
  { id: 'workspace-2', index: 2, name: 'Workspace 2' },
  { id: 'workspace-3', index: 3, name: 'Workspace 3' },
  { id: 'workspace-4', index: 4, name: 'Workspace 4' },
];

export function workspaceById(id: WorkspaceId): WorkspaceDefinition {
  return WORKSPACES.find((workspace) => workspace.id === id) ?? WORKSPACES[0];
}

export function workspaceIndex(id: WorkspaceId): number {
  return workspaceById(id).index;
}
