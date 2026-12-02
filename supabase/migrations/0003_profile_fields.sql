alter table public.profiles
  add column gender text
    check (gender in ('woman', 'man', 'nonbinary', 'other', 'prefer_not_to_say')),
  add column interested_in text
    check (interested_in in ('women', 'men', 'everyone')),
  add column intention text
    check (intention in ('long_term', 'dating', 'friendship', 'unsure')),
  add column city text
    check (char_length(city) <= 100),
  add column bio text
    check (char_length(bio) <= 500);

alter table public.profiles
  add constraint profiles_display_name_not_blank
  check (char_length(btrim(display_name)) > 0);
