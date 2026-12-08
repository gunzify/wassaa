import { next, rewrite } from '@vercel/functions';

/**
 * `vercel.json` rewrites cannot override an existing static file, so `/` on
 * c2 would otherwise serve the member SPA. This runs before the filesystem and
 * serves the console at the bare subdomain while keeping the URL unchanged.
 */
export default function proxy(request: Request) {
  const url = new URL(request.url);
  if (url.hostname === 'c2.wassaadating.com' && (url.pathname === '/' || url.pathname === '/index.html')) {
    return rewrite(new URL('/admin/index.html', request.url));
  }
  return next();
}
