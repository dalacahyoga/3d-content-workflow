// Akun & channel: data akun platform (YouTube, TikTok, Instagram, Facebook) dari data/channel.json.
import { getChannel, updateAccount, type Account } from '@/lib/store';

export async function GET() {
  return Response.json(getChannel());
}

/** Body: { platform, patch: { name?, handle?, url?, status?, notes?, todo? } } */
export async function POST(req: Request) {
  try {
    const { platform, patch } = (await req.json()) as { platform: Account['platform']; patch: Partial<Account> };
    return Response.json(updateAccount(platform, patch ?? {}));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
