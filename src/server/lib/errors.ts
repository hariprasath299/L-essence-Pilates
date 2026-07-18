// Service-layer error that maps 1:1 onto an HTTP response. Routes catch it
// and serialize { error: message } with the status; anything else is a 500
// with a generic body, so internals never leak to the client.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}
