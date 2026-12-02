import { signedUrlCache } from '../src/lib/signedUrlCache';

beforeEach(() => signedUrlCache.clear());

test('returns a cached value before it expires', () => {
  signedUrlCache.set('k', 'v', 1000, 100);
  expect(signedUrlCache.get('k', 200)).toBe('v');
});

test('expires a value after its ttl', () => {
  signedUrlCache.set('k', 'v', 1000, 100);
  expect(signedUrlCache.get('k', 1200)).toBeNull();
});
