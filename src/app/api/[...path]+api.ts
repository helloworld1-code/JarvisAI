import { forwardToApi } from '@/lib/server/forward-to-api';

// every /api/* request goes on to JarvisAI's server (see src/lib/server/forward-to-api.ts)
export const GET = forwardToApi;
export const POST = forwardToApi;
export const PUT = forwardToApi;
export const PATCH = forwardToApi;
export const DELETE = forwardToApi;
export const OPTIONS = forwardToApi;
