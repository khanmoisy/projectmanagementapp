import { getEvent, toWebRequest } from '@tanstack/start-server-core';
import { getCurrentSSRRequest } from './ssr-context';

/**
 * Resolves the current request for server functions.
 * Priority:
 * 1. Explicitly provided request in context
 * 2. Current SSR request from SSR context (during SSR)
 * 3. Current SSR event via getEvent() + toWebRequest()
 * 4. Throws explicit error if neither is available
 */
export function getServerRequest(context?: { request?: Request }): Request {
  // 1. Use explicitly provided request in context
  if (context?.request) {
    return context.request;
  }

  // 2. Try to get current SSR request from SSR context (during SSR)
  const ssrRequest = getCurrentSSRRequest();
  if (ssrRequest) {
    return ssrRequest;
  }

  // 3. Try to get current SSR event and convert to Web Request
  try {
    const event = getEvent();
    if (event) {
      const request = toWebRequest(event);
      if (request) {
        return request;
      }
    }
  } catch {
    // getEvent() throws if no event in context
  }

  // 4. No valid request available
  throw new Error('No request context available. Server function requires authentication context.');
}