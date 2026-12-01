import { supabase } from '../src/lib/supabase';

test('supabase client is created with an auth session store', () => {
  expect(supabase).toBeDefined();
  expect(typeof supabase.auth.getSession).toBe('function');
});
