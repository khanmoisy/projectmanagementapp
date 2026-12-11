import { eventHandler, toWebRequest } from '@tanstack/start-server-core';
import { auth } from '~/lib/auth';

// Export a handler for Better Auth routes
export default eventHandler(async (event) => {
  const request = toWebRequest(event);
  if (!request) {
    return new Response('No request', { status: 400 });
  }
  const response = await auth.handler(request);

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