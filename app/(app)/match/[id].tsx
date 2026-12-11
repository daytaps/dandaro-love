import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import {
  getConversationForMatch,
  listMessages,
  markConversationRead,
  sendMessage,
  subscribeToMessages,
  type ChatMessage,
  type ConversationHeader,
} from '../../../src/features/chat/chatApi';
import { getSignedPhotoUrl } from '../../../src/features/profile/photoApi';

type ChatMessageRow = ChatMessage & { status?: 'sending' | 'failed' };

const PAGE_SIZE = 50;

function compareMessages(a: ChatMessage, b: ChatMessage): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

function sortMessages(list: ChatMessageRow[]): ChatMessageRow[] {
  return [...list].sort(compareMessages);
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function mergeServer(
  existing: ChatMessageRow[],
  incoming: ChatMessage[]
): ChatMessageRow[] {
  const map = new Map<string, ChatMessageRow>();
  existing.forEach((message) => map.set(message.id, message));
  incoming.forEach((message) => {
    const previous = map.get(message.id);
    map.set(message.id, previous ? { ...previous, ...message, status: undefined } : message);
  });
  return sortMessages([...map.values()]);
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [header, setHeader] = useState<ConversationHeader | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [messages, setMessages] = useState<ChatMessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const focusedRef = useRef(false);
  const conversationIdRef = useRef<string | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const listRef = useRef<FlatList<ChatMessageRow>>(null);
  const pendingScrollRef = useRef(false);

  const markRead = useCallback(() => {
    const conversationId = conversationIdRef.current;
    if (conversationId) markConversationRead(conversationId).catch(() => {});
  }, []);

  const refetch = useCallback(async () => {
    const conversationId = conversationIdRef.current;
    if (!conversationId) return;
    try {
      const page = await listMessages(conversationId);
      if (!mountedRef.current) return;
      setMessages((previous) => mergeServer(previous, page));
      if (page.length >= PAGE_SIZE) setHasMore(true);
      if (focusedRef.current) markRead();
    } catch {
      // A background refresh failure leaves the existing messages in place.
    }
  }, [markRead]);

  const handleInsert = useCallback(
    (incoming: ChatMessage) => {
      setMessages((previous) => mergeServer(previous, [incoming]));
      if (focusedRef.current) markRead();
    },
    [markRead]
  );

  const handleStatus = useCallback(
    (status: string) => {
      if (status === 'SUBSCRIBED') void refetch();
    },
    [refetch]
  );

  const load = useCallback(async () => {
    try {
      const conversation = await getConversationForMatch(id);
      if (!mountedRef.current) return;

      if (!conversation) {
        setUnavailable(true);
        setLoading(false);
        return;
      }

      const isNewConversation = conversationIdRef.current !== conversation.conversationId;
      conversationIdRef.current = conversation.conversationId;
      setUnavailable(false);
      setError(null);
      setHeader(conversation);
      setPhotoUrl(null);
      if (isNewConversation) setMessages([]);

      if (unsubscribeRef.current) unsubscribeRef.current();
      unsubscribeRef.current = subscribeToMessages(
        conversation.conversationId,
        handleInsert,
        handleStatus
      );

      const page = await listMessages(conversation.conversationId);
      if (!mountedRef.current) return;

      setMessages((previous) => mergeServer(previous, page));
      setHasMore(page.length >= PAGE_SIZE);
      pendingScrollRef.current = page.length > 0;
      markRead();
      setLoading(false);
    } catch (e) {
      if (!mountedRef.current) return;
      setError(e instanceof Error ? e.message : 'Something went wrong.');
      setLoading(false);
    }
  }, [id, handleInsert, handleStatus, markRead]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => subscription.remove();
  }, [refetch]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      const conversationId = conversationIdRef.current;
      if (!conversationId) {
        void load();
      } else {
        markConversationRead(conversationId).catch(() => {});
        void refetch();
      }
      return () => {
        focusedRef.current = false;
      };
    }, [load, refetch])
  );

  useEffect(() => {
    const path = header?.photoPath;
    if (!path) return;
    let active = true;
    getSignedPhotoUrl(path)
      .then((url) => {
        if (active) setPhotoUrl(url);
      })
      .catch(() => {
        if (active) setPhotoUrl(null);
      });
    return () => {
      active = false;
    };
  }, [header?.photoPath]);

  const submit = useCallback(async (messageId: string, body: string) => {
    const conversationId = conversationIdRef.current;
    if (!conversationId) return;

    setSending(true);
    setSendError(null);
    try {
      const saved = await sendMessage(conversationId, body, messageId);
      if (!mountedRef.current) return;
      setMessages((previous) => mergeServer(previous, [saved]));
    } catch (e) {
      if (!mountedRef.current) return;
      setSendError(e instanceof Error && e.message ? e.message : 'Something went wrong.');
      setMessages((previous) =>
        previous.map((message) =>
          message.id === messageId ? { ...message, status: 'failed' } : message
        )
      );
    } finally {
      if (mountedRef.current) setSending(false);
    }
  }, []);

  const handleSend = useCallback(() => {
    const conversationId = conversationIdRef.current;
    const body = input.trim();
    if (!conversationId || body === '' || sending) return;

    const messageId = randomUUID();
    const optimistic: ChatMessageRow = {
      id: messageId,
      conversationId,
      senderId: 'self',
      body,
      createdAt: new Date().toISOString(),
      status: 'sending',
    };
    setMessages((previous) =>
      sortMessages([...previous.filter((message) => message.id !== messageId), optimistic])
    );
    setInput('');
    void submit(messageId, body);
  }, [input, sending, submit]);

  const handleRetry = useCallback(
    (message: ChatMessageRow) => {
      setSendError(null);
      setMessages((previous) =>
        previous.map((row) =>
          row.id === message.id ? { ...row, status: 'sending' } : row
        )
      );
      void submit(message.id, message.body);
    },
    [submit]
  );

  const handleLoadOlder = useCallback(async () => {
    const conversationId = conversationIdRef.current;
    const oldest = messages[0];
    if (!conversationId || !oldest || olderLoading) return;

    setOlderLoading(true);
    try {
      const page = await listMessages(conversationId, {
        createdAt: oldest.createdAt,
        id: oldest.id,
      });
      if (!mountedRef.current) return;
      setMessages((previous) => mergeServer(previous, page));
      setHasMore(page.length >= PAGE_SIZE);
    } catch {
      // Older-page failures leave the current history intact.
    } finally {
      if (mountedRef.current) setOlderLoading(false);
    }
  }, [messages, olderLoading]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (unavailable) {
    return (
      <View style={styles.center}>
        <Text style={styles.unavailable}>This conversation is unavailable.</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
        <Pressable
          style={styles.retryButton}
          onPress={() => {
            setLoading(true);
            setError(null);
            void load();
          }}
          accessibilityRole="button"
        >
          <Text style={styles.retryButtonText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (!header) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  const canSend = input.trim() !== '' && !sending;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
        >
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        {photoUrl ? (
          <Image source={{ uri: photoUrl }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]} />
        )}
        <Text style={styles.name} numberOfLines={1}>
          {header.displayName}
        </Text>
      </View>

      <FlatList
        ref={listRef}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={messages}
        keyExtractor={(item) => item.id}
        onContentSizeChange={() => {
          if (pendingScrollRef.current) {
            pendingScrollRef.current = false;
            listRef.current?.scrollToEnd({ animated: false });
          }
        }}
        ListHeaderComponent={
          hasMore ? (
            <Pressable
              style={styles.loadOlder}
              onPress={() => void handleLoadOlder()}
              disabled={olderLoading}
              accessibilityRole="button"
            >
              <Text style={styles.loadOlderText}>Load older</Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={<Text style={styles.empty}>Say hello.</Text>}
        renderItem={({ item }) => {
          const own = item.senderId !== header.otherProfileId;
          return (
            <View style={[styles.bubbleRow, own ? styles.rowOwn : styles.rowOther]}>
              <View style={[styles.bubble, own ? styles.bubbleOwn : styles.bubbleOther]}>
                <Text style={own ? styles.bubbleOwnText : styles.bubbleOtherText}>
                  {item.body}
                </Text>
                <Text style={own ? styles.bubbleOwnTime : styles.bubbleOtherTime}>
                  {formatMessageTime(item.createdAt)}
                </Text>
                {item.status === 'failed' ? (
                  <Pressable onPress={() => handleRetry(item)} accessibilityRole="button">
                    <Text style={styles.retryText}>Tap to retry</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        }}
      />

      {sendError ? <Text style={styles.sendError}>{sendError}</Text> : null}

      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          placeholder="Write a message"
          value={input}
          onChangeText={setInput}
          multiline
          maxLength={2000}
        />
        <Pressable
          style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
          onPress={handleSend}
          disabled={!canSend}
          accessibilityRole="button"
        >
          <Text style={styles.sendButtonText}>Send</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f1',
    backgroundColor: '#0E7C7B',
  },
  backButton: { paddingHorizontal: 8, paddingVertical: 4, marginRight: 4 },
  backText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#e6eeec' },
  avatarPlaceholder: { borderWidth: 1, borderColor: '#cfd8d6' },
  name: { marginLeft: 12, flex: 1, fontSize: 17, fontWeight: '700', color: '#ffffff' },
  list: { flex: 1 },
  listContent: { padding: 16, flexGrow: 1 },
  loadOlder: { alignItems: 'center', paddingVertical: 10 },
  loadOlderText: { color: '#0B4F4A', fontWeight: '600' },
  empty: { fontSize: 16, color: '#555', textAlign: 'center', marginTop: 24 },
  bubbleRow: { flexDirection: 'row', marginVertical: 4 },
  rowOwn: { justifyContent: 'flex-end' },
  rowOther: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '78%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleOwn: { backgroundColor: '#0E7C7B' },
  bubbleOther: { backgroundColor: '#eef2f1' },
  bubbleOwnText: { color: '#ffffff', fontSize: 16 },
  bubbleOtherText: { color: '#0B4F4A', fontSize: 16 },
  bubbleOwnTime: { color: '#d7eceb', fontSize: 11, marginTop: 2, textAlign: 'right' },
  bubbleOtherTime: { color: '#55706d', fontSize: 11, marginTop: 2 },
  retryText: { color: '#b3261e', fontSize: 13, fontWeight: '700', marginTop: 4 },
  sendError: { color: '#b3261e', paddingHorizontal: 16, paddingBottom: 8 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#eef2f1',
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#eef2f1',
    color: '#0B4F4A',
    fontSize: 16,
  },
  sendButton: {
    marginLeft: 8,
    backgroundColor: '#0E7C7B',
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  sendButtonDisabled: { backgroundColor: '#9db8b6' },
  sendButtonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
  unavailable: { fontSize: 16, color: '#555', textAlign: 'center' },
  error: { color: '#b3261e', textAlign: 'center' },
  retryButton: {
    marginTop: 16,
    backgroundColor: '#0E7C7B',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  retryButtonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
});
