jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../src/features/auth/authApi', () => ({
  requestPhoneOtp: jest.fn(),
}));

import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { requestPhoneOtp } from '../src/features/auth/authApi';
import SignUpScreen from '../app/(auth)/sign-up';

const requestPhoneOtpMock = requestPhoneOtp as jest.Mock;

beforeEach(() => jest.clearAllMocks());

test('shows the international preview while typing a local number', async () => {
  const view = await render(<SignUpScreen />);
  await fireEvent.changeText(view.getByPlaceholderText(/Phone number/), '0620197353');
  expect(view.getByText('+27 62 019 7353')).toBeTruthy();
});

test('does not send an invalid phone number', async () => {
  const view = await render(<SignUpScreen />);
  await fireEvent.changeText(view.getByPlaceholderText(/Phone number/), '123');
  await fireEvent.changeText(view.getByPlaceholderText('Email address'), 'ada@example.com');
  expect(view.getByText('Enter a valid phone number.')).toBeTruthy();
  await fireEvent.press(view.getByText('Send phone code'));
  expect(requestPhoneOtpMock).not.toHaveBeenCalled();
});

test('sends the E.164 number and opens phone verification', async () => {
  requestPhoneOtpMock.mockResolvedValue(undefined);
  const view = await render(<SignUpScreen />);
  await fireEvent.changeText(view.getByPlaceholderText(/Phone number/), '0620197353');
  await fireEvent.changeText(view.getByPlaceholderText('Email address'), 'ada@example.com');
  await fireEvent.press(view.getByText('Send phone code'));

  await waitFor(() =>
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/verify-phone',
      params: { phone: '+27620197353', email: 'ada@example.com' },
    })
  );
  expect(requestPhoneOtpMock).toHaveBeenCalledWith('+27620197353');
});
