// File di assets/ (sfx, sampel suara).
import path from 'node:path';
import { serveFile } from '@/lib/serve';
import { ROOT } from '@/lib/store';

export async function GET(req: Request, ctx: RouteContext<'/api/assets-file/[...path]'>) {
  const { path: parts } = await ctx.params;
  return serveFile(req, path.join(ROOT, 'assets'), parts);
}
