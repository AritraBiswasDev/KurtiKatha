import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { auth, type AuthSession } from './auth';

export type UserRole = 'CUSTOMER' | 'ADMIN';

export class AuthError extends Error {
  public readonly statusCode: 401 | 403;
  public readonly code: 'UNAUTHENTICATED' | 'FORBIDDEN';

  constructor(message: string, statusCode: 401 | 403, code: 'UNAUTHENTICATED' | 'FORBIDDEN') {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function getOptionalSession(): Promise<AuthSession | null> {
  const reqHeaders = await headers();
  const session = await auth.api.getSession({
    headers: reqHeaders,
  });
  return session ?? null;
}

/**
 * Enforces an authenticated Better Auth session on Route Handlers and Server Actions.
 * Throws AuthError(401) if no valid session exists.
 */
export async function requireAuth(): Promise<AuthSession> {
  const session = await getOptionalSession();
  if (!session || !session.user) {
    throw new AuthError('Authentication required. Please sign in to continue.', 401, 'UNAUTHENTICATED');
  }
  return session;
}

/**
 * Enforces ADMIN role RBAC on Route Handlers and Server Actions.
 * Throws AuthError(401) if unauthenticated or AuthError(403) if non-admin.
 */
export async function requireAdmin(): Promise<AuthSession> {
  const session = await requireAuth();
  if (session.user.role !== 'ADMIN') {
    throw new AuthError('Forbidden: administrator access required.', 403, 'FORBIDDEN');
  }
  return session;
}

/**
 * Enforces resource ownership (IDOR prevention) on orders and tax invoices.
 */
export function assertOrderOwnership(orderUserId: string, session: AuthSession): void {
  if (session.user.role === 'ADMIN') return;
  if (orderUserId !== session.user.id) {
    throw new AuthError('Forbidden: you do not have permission to access this order.', 403, 'FORBIDDEN');
  }
}

export function authErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof AuthError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  return null;
}
