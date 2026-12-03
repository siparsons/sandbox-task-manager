export function requestOrigin(request: Request): string {
  // Render terminates TLS before forwarding requests to the Node server.
  // RENDER_EXTERNAL_URL is supplied by Render, never by a visitor's headers.
  return (
    process.env.APP_ORIGIN ||
    process.env.RENDER_EXTERNAL_URL ||
    new URL(request.url).origin
  );
}
