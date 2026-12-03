// Asisten chat (panel pojok kanan + chat di kartu Bank ide): POST = kirim pertanyaan (balasan stream NDJSON, lihat lib/assistant.ts), GET ?id= = riwayat percakapan.
import { askAssistant, getChat } from '@/lib/assistant';

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  const chat = getChat(id);
  if (!chat) return Response.json({ error: 'Percakapan tidak ditemukan' }, { status: 404 });
  return Response.json({ id: chat.id, messages: chat.messages });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { chatId?: string; message?: string; page?: string; ideaId?: string };
  const message = String(body.message ?? '').trim();
  if (!message) return Response.json({ error: 'Pertanyaan kosong' }, { status: 400 });
  if (message.length > 8000) return Response.json({ error: 'Pertanyaan terlalu panjang (maks 8000 karakter)' }, { status: 400 });
  let stream: ReadableStream<Uint8Array>;
  try {
    // ideaId = chat dari kartu Bank ide (konteks ide itu, riwayat di data/chat/idea-<id>.json)
    stream = askAssistant({ chatId: body.chatId, message, page: String(body.page ?? '/'), signal: req.signal, ideaId: body.ideaId ? String(body.ideaId) : undefined });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}
