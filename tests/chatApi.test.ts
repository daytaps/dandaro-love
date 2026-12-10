jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    rpc: jest.fn(),
    from: jest.fn(),
    channel: jest.fn(),
    removeChannel: jest.fn(),
  },
}));

import { supabase } from '../src/lib/supabase';
import {
  getConversationForMatch,
  listMessages,
  markConversationRead,
  sendMessage,
  subscribeToMessages,
} from '../src/features/chat/chatApi';

const auth = supabase.auth as unknown as { getSession: jest.Mock };
const rpc = supabase.rpc as unknown as jest.Mock;
const from = supabase.from as unknown as jest.Mock;

function mockQuery(result: unknown) {
  const query = {} as {
    select: jest.Mock;
    eq: jest.Mock;
    order: jest.Mock;
    limit: jest.Mock;
    or: jest.Mock;
    then: (
      resolve: (value: unknown) => unknown,
      reject: (reason: unknown) => unknown
    ) => Promise<unknown>;
  };
  for (const method of ['select', 'eq', 'order', 'limit', 'or'] as const) {
    query[method] = jest.fn(() => query);
  }
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  return query;
}

beforeEach(() => {
  jest.clearAllMocks();
  auth.getSession.mockResolvedValue({
    data: { session: { user: { id: 'user-1' } } },
  });
});

test('maps the conversation header and returns null when absent', async () => {
  rpc.mockResolvedValueOnce({ data: [{
    conversation_id: 'c1', other_profile_id: 'p2',
    display_name: 'Ada', photo_path: 'p2/1.jpg',
  }], error: null });

  await expect(getConversationForMatch('m1')).resolves.toEqual({
    conversationId: 'c1', otherProfileId: 'p2',
    displayName: 'Ada', photoPath: 'p2/1.jpg',
  });
  expect(rpc).toHaveBeenCalledWith('get_conversation_for_match', { p_match_id: 'm1' });

  rpc.mockResolvedValueOnce({ data: [], error: null });
  await expect(getConversationForMatch('m2')).resolves.toBeNull();
});

test('lists visible messages newest-first with a keyset cursor', async () => {
  const query = mockQuery({
    data: [
      { id: 'b', conversation_id: 'c1', sender_id: 'p2', body: 'Second', created_at: '2026-12-09T10:00:02Z' },
      { id: 'a', conversation_id: 'c1', sender_id: 'p1', body: 'First', created_at: '2026-12-09T10:00:01Z' },
    ],
    error: null,
  });
  from.mockReturnValue(query);

  await expect(listMessages('c1')).resolves.toEqual([
    { id: 'a', conversationId: 'c1', senderId: 'p1', body: 'First', createdAt: '2026-12-09T10:00:01Z' },
    { id: 'b', conversationId: 'c1', senderId: 'p2', body: 'Second', createdAt: '2026-12-09T10:00:02Z' },
  ]);
  expect(from).toHaveBeenCalledWith('messages');
  expect(query.eq).toHaveBeenCalledWith('conversation_id', 'c1');
  expect(query.eq).toHaveBeenCalledWith('moderation_state', 'visible');
  expect(query.order).toHaveBeenCalledWith('created_at', { ascending: false });
  expect(query.order).toHaveBeenCalledWith('id', { ascending: false });
  expect(query.limit).toHaveBeenCalledWith(50);

  await listMessages('c1', { createdAt: '2026-12-09T10:00:02Z', id: 'b' }, 20);
  expect(query.or).toHaveBeenCalledWith(
    'created_at.lt.2026-12-09T10:00:02Z,and(created_at.eq.2026-12-09T10:00:02Z,id.lt.b)'
  );
  expect(query.limit).toHaveBeenCalledWith(20);
});

test('sends a client-id message and maps the row', async () => {
  rpc.mockResolvedValue({ data: [{
    id: 'm-1', conversation_id: 'c1', sender_id: 'p1',
    body: 'Hello', created_at: '2026-12-09T10:00:00Z',
  }], error: null });

  await expect(sendMessage('c1', 'Hello', 'm-1')).resolves.toEqual({
    id: 'm-1', conversationId: 'c1', senderId: 'p1',
    body: 'Hello', createdAt: '2026-12-09T10:00:00Z',
  });
  expect(rpc).toHaveBeenCalledWith('send_message', {
    p_conversation_id: 'c1', p_body: 'Hello', p_id: 'm-1',
  });
});

test('marks a conversation read', async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  await markConversationRead('c1');
  expect(rpc).toHaveBeenCalledWith('mark_conversation_read', { p_conversation_id: 'c1' });
});

test('surfaces RPC errors', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'Not allowed' } });
  await expect(sendMessage('c1', 'Hi', 'm-2')).rejects.toThrow('Not allowed');
});

test('subscribes to conversation inserts and unsubscribes', () => {
  const channel: { on: jest.Mock; subscribe: jest.Mock } = {
    on: jest.fn(() => channel),
    subscribe: jest.fn((callback: (status: string) => void) => {
      callback('SUBSCRIBED');
      return channel;
    }),
  };
  const channelMock = (supabase as unknown as { channel: jest.Mock }).channel;
  const removeChannel = (supabase as unknown as { removeChannel: jest.Mock }).removeChannel;
  channelMock.mockReturnValue(channel);

  const onInsert = jest.fn();
  const onStatus = jest.fn();
  const unsubscribe = subscribeToMessages('c1', onInsert, onStatus);

  expect(channelMock).toHaveBeenCalledWith('messages:c1');
  expect(channel.on).toHaveBeenCalledWith(
    'postgres_changes',
    {
      event: 'INSERT',
      schema: 'public',
      table: 'messages',
      filter: 'conversation_id=eq.c1',
    },
    expect.any(Function)
  );
  expect(onStatus).toHaveBeenCalledWith('SUBSCRIBED');

  const handler = channel.on.mock.calls[0][2] as (payload: { new: unknown }) => void;
  handler({
    new: {
      id: 'm-1', conversation_id: 'c1', sender_id: 'p2',
      body: 'Hi', moderation_state: 'visible', created_at: '2026-12-09T10:00:00Z',
    },
  });
  expect(onInsert).toHaveBeenCalledWith({
    id: 'm-1', conversationId: 'c1', senderId: 'p2',
    body: 'Hi', createdAt: '2026-12-09T10:00:00Z',
  });

  unsubscribe();
  expect(removeChannel).toHaveBeenCalledWith(channel);
});
