import { defaultStreamHandler } from '@tanstack/react-start-server';
import { createRouter } from './router';
import { createStartHandler } from '@tanstack/react-start-server';
import { getRouterManifest } from '@tanstack/react-start-router-manifest';
import { setCurrentSSRRequest, getCurrentSSRRequest } from './server/ssr-context';

// Wrapper around createRouter that uses the current SSR request when no argument is provided
const createRouterWithRequest = (request?: Request) => {
  return createRouter(request ?? getCurrentSSRRequest());
};

// Custom handler callback that sets the SSR context before calling the default handler
const handlerWithRequest = async ({ request, router, responseHeaders }: { request: Request; router: any; responseHeaders: Headers }) => {
  if (!request) {
    return new Response('No request', { status: 400 });
  }

  const previousRequest = getCurrentSSRRequest();
  setCurrentSSRRequest(request);

  try {
    return await defaultStreamHandler({
      request,
      router: router ?? createRouter(request),
      responseHeaders,
    });
  } finally {
    // Restore previous request
    setCurrentSSRRequest(previousRequest);
  }
};

export default createStartHandler({
  createRouter: createRouterWithRequest,
  getRouterManifest,
})(handlerWithRequest);