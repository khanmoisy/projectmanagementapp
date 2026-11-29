import { createServerFn } from '@tanstack/react-start';
import { db, project, projectMember, user } from '@managementapp/db';
import { auth } from '~/lib/auth';
import { eq, and, ilike } from 'drizzle-orm';
import { z } from 'zod';
import { updateProjectSchema, addMemberSchema } from '@managementapp/validation';
import { getServerRequest } from '~/server/request';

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

export const getProjectsFn = createServerFn({ method: 'GET' }).handler(async ({ context }) => {
  'use server';
  const request = getServerRequest(context);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) throw new Error('Unauthorized');
  const projects = await db.select().from(project).where(eq(project.ownerId, session.user.id));
  return projects;
});

export const getProjectFn = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    'use server';
    await requireProjectRole(context, data.id, 'viewer');
    const projects = await db.select().from(project).where(eq(project.id, data.id));
    if (projects.length === 0) throw new Error('Not found');
    return projects[0];
  });

export const createProjectFn = createServerFn({ method: 'POST' })
  .validator(z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    status: z.enum(['planning', 'active', 'on_hold', 'completed', 'archived']).optional(),
    deadline: z.string().datetime().optional().or(z.date().optional()),
  }))
  .handler(async ({ data, context }) => {
    'use server';
    const request = getServerRequest(context);
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) throw new Error('Unauthorized');
    const [created] = await db.insert(project).values({
      ownerId: session.user.id,
      name: data.name,
      description: data.description,
      status: data.status || 'planning',
      deadline: data.deadline ? new Date(data.deadline as string) : null,
    }).returning();
    return created;
  });

export const updateProjectFn = createServerFn({ method: 'POST' })
  .validator(z.object({
    id: z.string().uuid(),
    data: updateProjectSchema,
  }))
  .handler(async ({ data, context }) => {
    'use server';
    await requireProjectRole(context, data.id, 'admin');
    const projects = await db.select().from(project).where(eq(project.id, data.id));
    if (projects.length === 0) throw new Error('Not found');
    const parsed = updateProjectSchema.parse(data.data);
    const updateData: any = { ...parsed, updatedAt: new Date() };
    if (parsed.deadline) {
      updateData.deadline = new Date(parsed.deadline as any);
    }
    const [updated] = await db.update(project).set(updateData).where(eq(project.id, data.id)).returning();
    return updated;
  });

export const deleteProjectFn = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    'use server';
    await requireProjectRole(context, data.id, 'owner');
    const projects = await db.select().from(project).where(eq(project.id, data.id));
    if (projects.length === 0) throw new Error('Not found');
    await db.delete(project).where(eq(project.id, data.id));
    return { success: true };
  });

export const getProjectMembersFn = createServerFn({ method: 'GET' })
  .validator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    'use server';
    await requireProjectRole(context, data.projectId, 'viewer');
    const p = await db.select().from(project).where(eq(project.id, data.projectId));
    if (p.length === 0) throw new Error('Not found');
    const members = await db
      .select({
        id: projectMember.id,
        projectId: projectMember.projectId,
        userId: projectMember.userId,
        role: projectMember.role,
        joinedAt: projectMember.joinedAt,
        userName: user.name,
        userEmail: user.email,
      })
      .from(projectMember)
      .innerJoin(user, eq(projectMember.userId, user.id))
      .where(eq(projectMember.projectId, data.projectId));
    return members;
  });

export const addProjectMemberFn = createServerFn({ method: 'POST' })
  .validator(addMemberSchema)
  .handler(async ({ data, context }) => {
    'use server';
    await requireProjectRole(context, data.projectId, 'admin');
    const p = await db.select().from(project).where(eq(project.id, data.projectId));
    if (p.length === 0) throw new Error('Not found');

    // Look up user by email (case-insensitive)
    const normalizedEmail = data.email.trim().toLowerCase();
    const foundUser = await db.select().from(user).where(ilike(user.email, normalizedEmail));
    if (foundUser.length === 0) {
      throw new Error('No registered user found with this email.');
    }
    const targetUserId = foundUser[0].id;

    // Check for duplicate membership (the unique constraint will also catch this)
    const existingMember = await db.select().from(projectMember).where(
      and(eq(projectMember.projectId, data.projectId), eq(projectMember.userId, targetUserId))
    );
    if (existingMember.length > 0) {
      throw new Error('User is already a member of this project.');
    }

    const [member] = await db.insert(projectMember).values({
      projectId: data.projectId,
      userId: targetUserId,
      role: data.role,
    }).returning();
    return member;
  });

export const removeProjectMemberFn = createServerFn({ method: 'POST' })
  .validator(z.object({ projectId: z.string().uuid(), userId: z.string() }))
  .handler(async ({ data, context }) => {
    'use server';
    await requireProjectRole(context, data.projectId, 'admin');
    const p = await db.select().from(project).where(eq(project.id, data.projectId));
    if (p.length === 0) throw new Error('Not found');
    await db.delete(projectMember).where(and(eq(projectMember.projectId, data.projectId), eq(projectMember.userId, data.userId)));
    return { success: true };
  });

export const updateProjectMemberRoleFn = createServerFn({ method: 'POST' })
  .validator(z.object({
    projectId: z.string().uuid(),
    userId: z.string(),
    role: z.enum(['owner', 'admin', 'member', 'viewer']),
  }))
  .handler(async ({ data, context }) => {
    'use server';
    // Require admin or owner to change roles
    await requireProjectRole(context, data.projectId, 'admin');
    const p = await db.select().from(project).where(eq(project.id, data.projectId));
    if (p.length === 0) throw new Error('Not found');

    // Get current role of target user
    const targetMember = await db.select().from(projectMember).where(
      and(eq(projectMember.projectId, data.projectId), eq(projectMember.userId, data.userId))
    );
    if (targetMember.length === 0) throw new Error('Member not found');

    const currentRole = targetMember[0].role;

    // Only owner can assign 'owner' role
    if (data.role === 'owner') {
      await requireProjectRole(context, data.projectId, 'owner');
    }

    // Prevent demoting the project owner
    if (currentRole === 'owner' && p[0].ownerId === data.userId) {
      throw new Error('Cannot change the project owner\'s role');
    }

    // Admins cannot promote to owner or demote other admins
    const requesterRole = await getUserProjectRole(context, data.projectId);
    if (requesterRole === 'admin') {
      if (data.role === 'owner') throw new Error('Admins cannot assign owner role');
      if (currentRole === 'admin' && data.role !== 'admin') throw new Error('Admins cannot demote other admins');
    }

    const [updated] = await db.update(projectMember)
      .set({ role: data.role })
      .where(and(eq(projectMember.projectId, data.projectId), eq(projectMember.userId, data.userId)))
      .returning();
    return updated;
  });