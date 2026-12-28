import type { Problem } from './schemas.ts';

/** Application error that maps onto an RFC 9457 problem+json response. */
export class OpenStudioError extends Error {
  readonly status: number;
  readonly code: string;
  readonly type: string;

  constructor(status: number, code: string, message: string, type = 'about:blank') {
    super(message);
    this.name = 'OpenStudioError';
    this.status = status;
    this.code = code;
    this.type = type;
  }

  toProblem(): Problem {
    return {
      type: this.type,
      title: this.message,
      status: this.status,
      detail: this.code,
      code: this.code,
    };
  }
}

export const notFound = (what: string) => new OpenStudioError(404, 'not_found', `${what} not found`);
export const badRequest = (message: string, code = 'bad_request') => new OpenStudioError(400, code, message);
export const conflict = (message: string, code = 'conflict') => new OpenStudioError(409, code, message);
export const unauthorized = (message = 'Authentication required') =>
  new OpenStudioError(401, 'unauthorized', message);
export const forbidden = (message = 'Forbidden') => new OpenStudioError(403, 'forbidden', message);
export const policyBlocked = (code: string, message: string) => new OpenStudioError(403, code, message);
