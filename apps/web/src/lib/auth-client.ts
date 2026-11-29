import { createAuthClient } from 'better-auth/react';

// Get base URL dynamically for both client and server
function getBaseURL() {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  // Server-side: use environment variable or construct from request
  return process.env.BETTER_AUTH_URL || process.env.APP_URL || 'http://localhost:3000';
}

// Custom fetch that uses the SSR-authenticated fetch on server side
const customFetch = async (url: string | URL | Request, options: RequestInit = {}): Promise<Response> => {
  // On server side, use the authenticated fetch if available
  if (typeof window === 'undefined' && (globalThis as any).__SSR_AUTH_FETCH__) {
    return (globalThis as any).__SSR_AUTH_FETCH__(url, options);
  }
  // On client side, use normal fetch with credentials
  return fetch(url, {
    ...options,
    credentials: 'include',
  });
};

// Create a base auth client
const baseAuthClient = createAuthClient({
  baseURL: getBaseURL(),
  fetchOptions: {
    credentials: 'include',
  },
  fetch: customFetch,
});

// Export a function to create an auth client with a specific fetch function
// This allows passing the SSR fetch context
export function createSSRClient(request?: Request) {
  if (!request || typeof window !== 'undefined') {
    return baseAuthClient;
  }

  const cookieHeader = request.headers.get('cookie');
  const ssrFetch = async (url: string | URL | Request, options: RequestInit = {}): Promise<Response> => {
    return fetch(url, {
      ...options,
      credentials: 'include',
      headers: {
        ...options.headers,
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
      },
    });
  };

  // Use the request's host to construct base URL
  const host = request.headers.get('host') || 'localhost:3000';
  const protocol = request.headers.get('x-forwarded-proto') || 'http';
  const baseURL = `${protocol}://${host}`;

  return createAuthClient({
    baseURL,
    fetchOptions: {
      credentials: 'include',
    },
    fetch: ssrFetch,
  });
}

// Alternative: Direct session check using the cookie - bypasses authClient
export async function getSessionFromCookie(request: Request) {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return { data: null, error: null };

  // Use the request's host to construct the session endpoint
  const host = request.headers.get('host') || 'localhost:3000';
  const protocol = request.headers.get('x-forwarded-proto') || 'http';
  const baseURL = `${protocol}://${host}`;

  const response = await fetch(`${baseURL}/api/auth/get-session`, {
    headers: {
      cookie: cookieHeader,
    },
    credentials: 'include',
  });

  if (!response.ok) return { data: null, error: null };
  return response.json();
}

export const authClient = baseAuthClient;
export const { signIn, signUp, signOut, useSession } = authClient;