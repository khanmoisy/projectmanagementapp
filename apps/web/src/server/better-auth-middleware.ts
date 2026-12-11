import { eventHandler, toWebRequest } from '@tanstack/start-server-core';
import { auth } from '~/lib/auth';

// Create a middleware that handles Better Auth routes
export default eventHandler(async (event) => {
  const request = toWebRequest(event);
  if (!request) {
    return;
  }
  const url = new URL(request.url);

  // Only handle /api/auth/* routes
  if (!url.pathname.startsWith('/api/auth/')) {
    return;
  }

  // Call Better Auth handler
  const response = await auth.handler(request);

  // Convert Better Auth response to Nitro response
  const headers = new Headers();
  response.headers.forEach((value, key) => {
    headers.set(key, value);
  });

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});