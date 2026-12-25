/** Throw from a handler to answer with that status. Fastify reads `statusCode` and builds the JSON body. */
export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}
