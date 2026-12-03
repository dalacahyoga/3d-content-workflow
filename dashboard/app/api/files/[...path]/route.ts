// File di videos/ (video final, klip, narasi, subtitle).
import { serveFile } from '@/lib/serve';
import { VIDEOS } from '@/lib/store';

export async function GET(req: Request, ctx: RouteContext<'/api/files/[...path]'>) {
  const { path } = await ctx.params;
  return serveFile(req, VIDEOS, path);
}
