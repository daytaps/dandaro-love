jest.mock('../src/lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { supabase } from '../src/lib/supabase';
import { listCities } from '../src/features/discovery/citiesApi';

const fromMock = supabase.from as unknown as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
});

test('lists cities ordered by name and maps country_code to countryCode', async () => {
  const order = jest.fn().mockResolvedValue({
    data: [
      {
        id: 'city-1',
        name: 'Harare',
        country_code: 'ZW',
        latitude: -17.8252,
        longitude: 31.0335,
      },
    ],
    error: null,
  });
  const select = jest.fn(() => ({ order }));
  fromMock.mockReturnValue({ select });

  await expect(listCities()).resolves.toEqual([
    {
      id: 'city-1',
      name: 'Harare',
      countryCode: 'ZW',
      latitude: -17.8252,
      longitude: 31.0335,
    },
  ]);

  expect(fromMock).toHaveBeenCalledWith('cities');
  expect(select).toHaveBeenCalledWith('id, name, country_code, latitude, longitude');
  expect(order).toHaveBeenCalledWith('name', { ascending: true });
});

test('throws when the cities query fails', async () => {
  const order = jest.fn().mockResolvedValue({ data: null, error: { message: 'boom' } });
  fromMock.mockReturnValue({ select: jest.fn(() => ({ order })) });

  await expect(listCities()).rejects.toThrow('boom');
});
