import { generateIdeas } from '@/lib/agents';
import { ideaChatCounts } from '@/lib/assistant';
import { addIdeas, listIdeas } from '@/lib/store';

export async function GET() {
  // chat = jumlah pesan chat ide (penanda di kartu)
  const chats = ideaChatCounts();
  return Response.json(listIdeas().map((i) => (chats[i.id] ? { ...i, chat: chats[i.id] } : i)));
}

/** Minta Claude membuat ide baru. Body: { count?, focus? } */
export async function POST(req: Request) {
  try {
    const { count = 6, focus = '' } = (await req.json().catch(() => ({}))) as { count?: number; focus?: string };
    const drafts = await generateIdeas(Math.min(Math.max(count, 1), 12), focus);
    const ideas = addIdeas(drafts.map((d) => ({ ...d, source: 'claude' })));
    return Response.json(ideas);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
