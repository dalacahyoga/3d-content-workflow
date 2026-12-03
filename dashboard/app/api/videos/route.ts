import { listVideos } from '@/lib/store';

export async function GET() {
  return Response.json(listVideos());
}
