// Custom server function handler that fixes the payload extraction issue
// The default handler passes the entire payload array to the action function,
// but the action function expects { data, context } object.

import { eventHandler, toWebRequest, getResponseStatus, getEvent } from "@tanstack/start-server-core";
import { startSerializer } from "@tanstack/start-client-core";
// @ts-expect-error - virtual module
import _serverFnManifest from "tsr:server-fn-manifest";
import { isRedirect, isNotFound } from "@tanstack/router-core";
import invariant from "tiny-invariant";

// Helper to handle redirects and not found errors from server functions
function handleRedirectOrNotFound(result: any): Response | null {
  if (isRedirect(result)) {
    return new Response(null, {
      status: 302,
      headers: {
        'Location': result.href || '/',
      },
    });
  }
  if (isNotFound(result)) {
    return new Response('Not Found', { status: 404 });
  }
  return null;
}

function sanitizeBase(base: string) {
  if (!base) {
    throw new Error(
      "🚨 process.env.TSS_SERVER_FN_BASE is required in start/server-handler/index"
    );
  }
  return base.replace(/^\/|\/$/g, "");
}

function handleResponseErrors(response: Response) {
  if (!response.ok) {
    const contentType = response.headers.get("content-type");
    const isJson = contentType && contentType.includes("application/json");
    if (contentType && contentType.includes("application/json")) {
      throw new Error("Server function error");
    }
    throw new Error("Server function error");
  }
  return response;
}

async function handleServerAction(event: any) {
  const request = toWebRequest(event);
  if (!request) {
    return new Response('No request', { status: 400 });
  }
  const response = await handleServerRequest({
    request,
    event
  });
  return response;
}

async function handleServerRequest({ request, event }: { request: Request; event: any }) {
  const controller = new AbortController();
  const signal = controller.signal;
  const abort = () => controller.abort();
  event.node.req.on("close", abort);
  const method = request.method;
  const url = new URL(request.url, "http://localhost:3000");
  const base = process.env.TSS_SERVER_FN_BASE || '/_server';
  const regex = new RegExp(`${sanitizeBase(base)}/([^/?#]+)`);
  const match = url.pathname.match(regex);
  const serverFnId = match ? match[1] : null;
  const search = Object.fromEntries(url.searchParams.entries()) as Record<string, string>;
  const isCreateServerFn = "createServerFn" in search;
  const isRaw = "raw" in search;
  if (typeof serverFnId !== "string") {
    throw new Error("Invalid server action param for serverFnId: " + serverFnId);
  }
  const serverFnInfo = (_serverFnManifest as Record<string, any>)[serverFnId];
  if (!serverFnInfo) {
    console.log("serverFnManifest", _serverFnManifest);
    throw new Error("Server function info not found for " + serverFnId);
  }
  if (process.env.NODE_ENV === "development")
    console.info(`
ServerFn Request: ${serverFnId}`);
  let fnModule;
  if (process.env.NODE_ENV === "development") {
    fnModule = await (globalThis as any).app.getRouter("server").internals.devServer.ssrLoadModule(serverFnInfo.extractedFilename);
  } else {
    fnModule = await serverFnInfo.importer();
  }
  if (!fnModule) {
    console.log("serverFnManifest", _serverFnManifest);
    throw new Error("Server function module not resolved for " + serverFnId);
  }
  const action = fnModule[serverFnInfo.functionName];
  if (!action) {
    console.log("serverFnManifest", _serverFnManifest);
    console.log("fnModule", fnModule);
    throw new Error(
      `Server function module export not resolved for serverFn ID: ${serverFnId}`
    );
  }
  const formDataContentTypes = [
    "multipart/form-data",
    "application/x-www-form-urlencoded"
  ];
  const response = await (async () => {
    try {
      let result = await (async () => {
        if (request.headers.get("Content-Type") && formDataContentTypes.some(
          (type) => {
            var _a;
            return (_a = request.headers.get("Content-Type")) == null ? void 0 : _a.includes(type);
          }
        )) {
          invariant(
            method.toLowerCase() !== "get",
            "GET requests with FormData payloads are not supported"
          );
          return await action(await request.formData(), signal);
        }
        if (method.toLowerCase() === "get") {
          let payload2: any = search;
          if (isCreateServerFn) {
            payload2 = search.payload;
          }
          payload2 = payload2 ? startSerializer.parse(payload2) : payload2;
          return await action(payload2, signal);
        }
        const jsonPayloadAsString = await request.text();
        const payload = startSerializer.parse(jsonPayloadAsString);

        // FIX: The client sends args as an array, but the action function expects { data, context }
        // Extract the first element of the payload array as the opts object
        const opts: any = Array.isArray(payload) && payload.length > 0 ? payload[0] : payload;

        if (isCreateServerFn) {
          return await action(opts, signal);
        }
        return await action(...(Array.isArray(opts) ? opts : [opts]), signal);
      })();
      if (result.result instanceof Response) {
        return result.result;
      }
      if (!isCreateServerFn) {
        result = result.result;
        if (result instanceof Response) {
          return result;
        }
      }
      if (isRedirect(result) || isNotFound(result)) {
        const redirectResponse = handleRedirectOrNotFound(result);
        if (redirectResponse) {
          return redirectResponse;
        }
      }
      return new Response(
        result !== void 0 ? startSerializer.stringify(result) : void 0,
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      );
    } catch (error) {
      if (error instanceof Response) {
        return error;
      }
      if (isRedirect(error) || isNotFound(error)) {
        const errorRedirectResponse = handleRedirectOrNotFound(error);
        if (errorRedirectResponse) {
          return errorRedirectResponse;
        }
      }
      console.info();
      console.info("Server Fn Error!");
      console.info();
      console.error(error);
      console.info();
      return new Response(startSerializer.stringify(error), {
        status: 500,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }
  })();
  event.node.req.removeListener("close", abort);
  if (isRaw) {
    return response;
  }
  return response;
}

export default eventHandler(handleServerAction);