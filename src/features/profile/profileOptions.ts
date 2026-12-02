export const GENDERS = [
  { value: 'woman', label: 'Woman' },
  { value: 'man', label: 'Man' },
  { value: 'non_binary', label: 'Non-binary' },
] as const;

export const INTERESTED_IN = [
  { value: 'women', label: 'Women' },
  { value: 'men', label: 'Men' },
  { value: 'everyone', label: 'Everyone' },
] as const;

export const INTENTIONS = [
  { value: 'long_term', label: 'Long-term relationship' },
  { value: 'short_term', label: 'Something casual' },
  { value: 'friends', label: 'Friends first' },
  { value: 'figuring_out', label: 'Figuring it out' },
] as const;

export type Gender = (typeof GENDERS)[number]['value'];
export type InterestedIn = (typeof INTERESTED_IN)[number]['value'];
export type Intention = (typeof INTENTIONS)[number]['value'];
