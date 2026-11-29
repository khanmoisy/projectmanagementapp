import { createServerFn } from '@tanstack/react-start';
import { auth } from '~/lib/auth';
import { getServerRequest } from '~/server/request';

export const getCurrentUserFn = createServerFn({ method: 'GET' })
  .handler(async ({ context }) => {
    'use server';
    const request = getServerRequest(context);
    const session = await auth.api.getSession({
      headers: request.headers,
    });
    return session?.user ?? null;
  });
