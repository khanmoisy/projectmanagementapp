// SSR Request Context
// This module provides access to the current SSR request during server-side rendering

let currentSSRRequest: Request | undefined;

export function setCurrentSSRRequest(request: Request | undefined) {
  currentSSRRequest = request;
}

export function getCurrentSSRRequest(): Request | undefined {
  return currentSSRRequest;
}