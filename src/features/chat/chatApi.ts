import { supabase } from '../../lib/supabase';

export type ChatMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
};

export type ConversationHeader = {
  conversationId: string;
  otherProfileId: string;
  displayName: string;
  photoPath: string | null;
};

export type MessageCursor = {
  createdAt: string;
  id: string;
};

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

function mapMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    body: row.body,
    createdAt: row.created_at,
  };
}

async function requireSession(): Promise<void> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);

  if (!data.session?.user) throw new Error('You must be signed in.');
}

export async function getConversationForMatch(
  matchId: string
): Promise<ConversationHeader | null> {
  await requireSession();

  const { data, error } = await supabase.rpc('get_conversation_for_match', {
    p_match_id: matchId,
  });

  if (error) throw new Error(error.message);

  const row = data?.[0];
  if (!row) return null;

  return {
    conversationId: row.conversation_id,
    otherProfileId: row.other_profile_id,
    displayName: row.display_name,
    photoPath: row.photo_path,
  };
}

export async function listMessages(
  conversationId: string,
  before?: MessageCursor,
  limit = 50
): Promise<ChatMessage[]> {
  await requireSession();

  let query = supabase
    .from('messages')
    .select('id, conversation_id, sender_id, body, created_at')
    .eq('conversation_id', conversationId)
    .eq('moderation_state', 'visible');

  if (before) {
    query = query.or(
      `created_at.lt.${before.createdAt},and(created_at.eq.${before.createdAt},id.lt.${before.id})`
    );
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as MessageRow[];

  return rows.map(mapMessage).reverse();
}

export async function sendMessage(
  conversationId: string,
  body: string,
  id: string
): Promise<ChatMessage> {
  await requireSession();

  const { data, error } = await supabase.rpc('send_message', {
    p_conversation_id: conversationId,
    p_body: body,
    p_id: id,
  });

  if (error) throw new Error(error.message);

  const row = data?.[0];
  if (!row) throw new Error('Message not sent.');

  return mapMessage(row);
}

export async function markConversationRead(conversationId: string): Promise<void> {
  await requireSession();

  const { error } = await supabase.rpc('mark_conversation_read', {
    p_conversation_id: conversationId,
  });

  if (error) throw new Error(error.message);
}

export function subscribeToMessages(
  conversationId: string,
  onInsert: (message: ChatMessage) => void,
  onStatus?: (status: string) => void
): () => void {
  const channel = supabase
    .channel('messages:' + conversationId)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: 'conversation_id=eq.' + conversationId,
      },
      (payload: { new: MessageRow }) => {
        onInsert(mapMessage(payload.new));
      }
    )
    .subscribe((status: string) => {
      onStatus?.(status);
    });

  return () => supabase.removeChannel(channel);
}
