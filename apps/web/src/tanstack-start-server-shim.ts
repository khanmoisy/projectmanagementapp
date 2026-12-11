// Shim for @tanstack/react-start/server to provide missing exports
import { defineEventHandler } from 'h3';

// Convert h3 event to Web Request
export function toWebRequest(event: any): Request {
  const url = new URL(event.node.req.url || '/', `http://${event.node.req.headers.host || 'localhost'}`);
  const method = event.node.req.method || 'GET';
  const headers = new Headers();

  for (const [key, value] of Object.entries(event.node.req.headers)) {
    if (value !== undefined) {
      headers.set(key, Array.isArray(value) ? value[0] : String(value));
    }
  }

  // Create a ReadableStream from the Node.js IncomingMessage
  const body = event.node.req;

  const requestInit: RequestInit = {
    method,
    headers,
    // For GET/HEAD requests, don't include body
    ...(method !== 'GET' && method !== 'HEAD' ? {
      body: new ReadableStream({
        start(controller) {
          body.on('data', (chunk: Buffer) => {
            controller.enqueue(chunk);
          });
          body.on('end', () => {
            controller.close();
          });
          body.on('error', (err: Error) => {
            controller.error(err);
          });
        }
      })
    } : {})
  };

  return new Request(url.toString(), requestInit);
}

export { defineEventHandler };

// Also re-export everything from react-start-server
export * from '@tanstack/react-start-server';
export * from '@tanstack/start-server-core';