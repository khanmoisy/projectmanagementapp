import { createServerFn } from '@tanstack/react-start';
import { db, task, project, projectMember } from '@managementapp/db';
import { auth } from '~/lib/auth';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { updateTaskSchema, createTaskSchema } from '@managementapp/validation';
import { getServerRequest } from '~/server/request';

const taskStatusSchema = z.enum(['todo', 'in_progress', 'review', 'done']);
const taskPrioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);

/**
 * Get the user's role in a project.
 * Returns: 'owner' | 'admin' | 'member' | 'viewer' | null
 */
async function getUserProjectRole(context: { request?: Request } | undefined, projectId: string): Promise<'owner' | 'admin' | 'member' | 'viewer' | null> {
  'use server';
  const request = getServerRequest(context);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return null;

  // Check if user is project owner
  const p = await db.select().from(project).where(eq(project.id, projectId));
  if (p.length > 0 && p[0].ownerId === session.user.id) return 'owner';

  // Check project membership
  const m = await db
    .select()
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, session.user.id)));
  if (m.length === 0) return null;

  return m[0].role;
}

/**
 * Verify user has at least the required role for a project.
 * Throws if unauthorized.
 * Role hierarchy: owner > admin > member > viewer
 */
async function requireProjectRole(
  context: { request?: Request } | undefined,
  projectId: string,
  requiredRole: 'owner' | 'admin' | 'member' | 'viewer'
): Promise<{ session: any; role: 'owner' | 'admin' | 'member' | 'viewer' }> {
  const role = await getUserProjectRole(context, projectId);
  if (!role) throw new Error('Unauthorized');

  const roleHierarchy = { owner: 4, admin: 3, member: 2, viewer: 1 };
  if (roleHierarchy[role] < roleHierarchy[requiredRole]) {
    throw new Error('Forbidden: insufficient permissions');
  }

  const request = getServerRequest(context);
  const session = await auth.api.getSession({ headers: request.headers });
  return { session, role };
}

/**
 * Ensure user can access a task (at least viewer role on the project).
 * Returns task and session for authorized users.
 */
async function ensureTaskAccess(context: { request?: Request } | undefined, taskId: string) {
  'use server';
  const request = getServerRequest(context);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) throw new Error('Unauthorized');

  const t = await db.select().from(task).where(eq(task.id, taskId));
  if (t.length === 0) throw new Error('Not found');
  const projectId = t[0].projectId;

  await requireProjectRole(context, projectId, 'viewer');
  return { session, task: t[0], projectId };
}

/**
 * Ensure user can modify tasks (at least member role on the project).
 * Returns task and session for authorized users.
 */
async function ensureTaskModifyAccess(context: { request?: Request } | undefined, taskId: string) {
  'use server';
  const request = getServerRequest(context);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) throw new Error('Unauthorized');

  const t = await db.select().from(task).where(eq(task.id, taskId));
  if (t.length === 0) throw new Error('Not found');
  const projectId = t[0].projectId;

  await requireProjectRole(context, projectId, 'member');
  return { session, task: t[0], projectId };
}

const getTasksValidator = z.object({ projectId: z.string().uuid() });
const updateTaskValidator = z.object({
  id: z.string().uuid(),
  data: updateTaskSchema,
});
const deleteTaskValidator = z.object({ id: z.string().uuid() });

export const getTasksFn = createServerFn({ method: 'GET' })
  .validator(getTasksValidator)
  .handler(async ({ data, context }) => {
    'use server';
    await requireProjectRole(context, data.projectId, 'viewer');
    const tasks = await db.select().from(task).where(eq(task.projectId, data.projectId));
    return tasks;
  });

export const createTaskFn = createServerFn({ method: 'POST' })
  .validator(createTaskSchema)
  .handler(async ({ data, context }) => {
    'use server';
    const { session } = await requireProjectRole(context, data.projectId, 'member');
    const [created] = await db.insert(task).values({
      projectId: data.projectId,
      title: data.title,
      description: data.description,
      status: data.status || 'todo',
      priority: data.priority || 'medium',
      deadline: data.deadline ? new Date(data.deadline) : null,
      createdBy: session.user.id,
      position: 0,
    }).returning();
    return created;
  });

export const updateTaskFn = createServerFn({ method: 'POST' })
  .validator(updateTaskValidator)
  .handler(async ({ data, context }) => {
    'use server';
    await ensureTaskModifyAccess(context, data.id);
    const parsed = updateTaskSchema.parse(data.data);
    const updateData: any = { ...parsed, updatedAt: new Date() };
    if (parsed.deadline) {
      updateData.deadline = new Date(parsed.deadline as any);
    }
    const [updated] = await db.update(task).set(updateData).where(eq(task.id, data.id)).returning();
    return updated;
  });

export const deleteTaskFn = createServerFn({ method: 'POST' })
  .validator(deleteTaskValidator)
  .handler(async ({ data, context }) => {
    'use server';
    await ensureTaskModifyAccess(context, data.id);
    await db.delete(task).where(eq(task.id, data.id));
    return { success: true };
  });