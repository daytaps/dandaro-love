jest.mock('expo-router', () => {
  const React = require('react');
  return {
    router: { back: jest.fn() },
    useLocalSearchParams: () => ({ id: 'm1' }),
    useFocusEffect: (callback: () => void | (() => void)) => {
      React.useEffect(callback, []);
    },
  };
});
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'temp-1') }));
jest.mock('../src/features/chat/chatApi', () => ({
  getConversationForMatch: jest.fn(),
  listMessages: jest.fn(),
  sendMessage: jest.fn(),
  markConversationRead: jest.fn(),
  subscribeToMessages: jest.fn(),
}));
jest.mock('../src/features/profile/photoApi', () => ({ getSignedPhotoUrl: jest.fn() }));

import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  getConversationForMatch,
  listMessages,
  markConversationRead,
  sendMessage,
  subscribeToMessages,
} from '../src/features/chat/chatApi';
import ChatScreen from '../app/(app)/match/[id]';

const header = {
  conversationId: 'c1', otherProfileId: 'p2',
  displayName: 'Ada', photoPath: null,
};
const message = {
  id: 'x1', conversationId: 'c1', senderId: 'p2',
  body: 'Hello', createdAt: '2026-12-09T10:00:00Z',
};

const getHeaderMock = getConversationForMatch as jest.Mock;
const listMock = listMessages as jest.Mock;
const sendMock = sendMessage as jest.Mock;
const readMock = markConversationRead as jest.Mock;
const subscribeMock = subscribeToMessages as jest.Mock;

let onInsert: ((incoming: typeof message) => void) | undefined;
let onStatus: ((status: string) => void) | undefined;

beforeEach(() => {
  jest.clearAllMocks();
  getHeaderMock.mockResolvedValue(header);
  listMock.mockResolvedValue([message]);
  readMock.mockResolvedValue(undefined);
  subscribeMock.mockImplementation((_id, insert, status) => {
    onInsert = insert;
    onStatus = status;
    return jest.fn();
  });
});

test('loads the conversation and marks it read', async () => {
  const view = await render(<ChatScreen />);
  expect(await view.findByText('Ada')).toBeTruthy();
  expect(await view.findByText('Hello')).toBeTruthy();
  await waitFor(() => expect(readMock).toHaveBeenCalledWith('c1'));
});

test('shows the empty state', async () => {
  listMock.mockResolvedValue([]);
  const view = await render(<ChatScreen />);
  expect(await view.findByText('Say hello.')).toBeTruthy();
});

test('shows the unavailable state for a non-member', async () => {
  getHeaderMock.mockResolvedValue(null);
  const view = await render(<ChatScreen />);
  expect(await view.findByText('This conversation is unavailable.')).toBeTruthy();
});

test('sends optimistically and clears the input', async () => {
  sendMock.mockResolvedValue({
    ...message, id: 'temp-1', senderId: 'p1', body: 'Hi',
  });
  const view = await render(<ChatScreen />);
  await view.findByText('Hello');

  await fireEvent.changeText(view.getByPlaceholderText('Write a message'), 'Hi');
  await fireEvent.press(view.getByText('Send'));

  expect(await view.findByText('Hi')).toBeTruthy();
  expect(sendMock).toHaveBeenCalledWith('c1', 'Hi', 'temp-1');
});

test('marks a failed send and retries with the same id', async () => {
  sendMock.mockRejectedValueOnce(new Error('Network error'));
  const view = await render(<ChatScreen />);
  await view.findByText('Hello');

  await fireEvent.changeText(view.getByPlaceholderText('Write a message'), 'Hi');
  await fireEvent.press(view.getByText('Send'));

  expect(await view.findByText('Network error')).toBeTruthy();
  expect(view.getByText('Tap to retry')).toBeTruthy();

  sendMock.mockResolvedValue({ ...message, id: 'temp-1', senderId: 'p1', body: 'Hi' });
  await fireEvent.press(view.getByText('Tap to retry'));
  expect(sendMock).toHaveBeenLastCalledWith('c1', 'Hi', 'temp-1');
});

test('appends realtime messages once and refetches after reconnecting', async () => {
  const view = await render(<ChatScreen />);
  await view.findByText('Hello');

  readMock.mockClear();

  const incoming = {
    id: 'x2', conversationId: 'c1', senderId: 'p2',
    body: 'Again', createdAt: '2026-12-09T10:00:01Z',
  };
  await act(async () => {
    onInsert?.(incoming);
    onInsert?.(incoming);
  });
  expect(view.getAllByText('Again')).toHaveLength(1);
  expect(readMock).toHaveBeenCalledWith('c1');
  expect(view.getAllByText(/\d{2}:\d{2}/).length).toBeGreaterThan(0);

  listMock.mockClear();
  await act(async () => {
    onStatus?.('SUBSCRIBED');
  });
  await waitFor(() => expect(listMock).toHaveBeenCalled());
  expect(view.getByText('Again')).toBeTruthy();
});
