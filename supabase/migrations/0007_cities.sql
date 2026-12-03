create table public.cities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country_code char(2) not null,
  latitude double precision not null,
  longitude double precision not null
);

create unique index cities_name_country
  on public.cities (lower(name), country_code);

alter table public.cities enable row level security;

create policy "cities_select_authenticated" on public.cities
  for select to authenticated using (true);

insert into public.cities (name, country_code, latitude, longitude)
values
  ('Johannesburg', 'ZA', -26.2041, 28.0473),
  ('Pretoria', 'ZA', -25.7479, 28.2293),
  ('Cape Town', 'ZA', -33.9249, 18.4241),
  ('Durban', 'ZA', -29.8587, 31.0218),
  ('Gqeberha', 'ZA', -33.9608, 25.6022),
  ('Bloemfontein', 'ZA', -29.0852, 26.1596),
  ('East London', 'ZA', -33.0198, 27.9039),
  ('Polokwane', 'ZA', -23.9045, 29.4689),
  ('Mbombela', 'ZA', -25.4753, 30.9694),
  ('Kimberley', 'ZA', -28.7282, 24.7499),
  ('Rustenburg', 'ZA', -25.6544, 27.2559),
  ('Pietermaritzburg', 'ZA', -29.6006, 30.3794),
  ('Harare', 'ZW', -17.8252, 31.0335),
  ('Bulawayo', 'ZW', -20.1325, 28.6265),
  ('Mutare', 'ZW', -18.9707, 32.6709),
  ('Gweru', 'ZW', -19.4500, 29.8167),
  ('Masvingo', 'ZW', -20.0637, 30.8277),
  ('Victoria Falls', 'ZW', -17.9243, 25.8572),
  ('Lusaka', 'ZM', -15.3875, 28.3228),
  ('Ndola', 'ZM', -12.9587, 28.6366),
  ('Kitwe', 'ZM', -12.8024, 28.2132),
  ('Livingstone', 'ZM', -17.8419, 25.8544),
  ('Gaborone', 'BW', -24.6282, 25.9231),
  ('Francistown', 'BW', -21.1661, 27.5144),
  ('Windhoek', 'NA', -22.5609, 17.0658),
  ('Swakopmund', 'NA', -22.6792, 14.5272),
  ('Maputo', 'MZ', -25.9692, 32.5732),
  ('Beira', 'MZ', -19.8437, 34.8389),
  ('Other (South Africa)', 'ZA', -30.5595, 22.9375),
  ('Other (Zimbabwe)', 'ZW', -19.0154, 29.1549),
  ('Other (Zambia)', 'ZM', -13.1339, 27.8493),
  ('Other (Botswana)', 'BW', -22.3285, 24.6849),
  ('Other (Namibia)', 'NA', -22.9576, 18.4904),
  ('Other (Mozambique)', 'MZ', -18.6657, 35.5296);

alter table public.profiles
  add column city_id uuid references public.cities (id);

with cleaned as (
  select id,
         lower(btrim(city)) as value
    from public.profiles
   where city is not null
     and btrim(city) <> ''
),
stripped as (
  select id,
         btrim(regexp_replace(
           value,
           ',\s*(south africa|zimbabwe|zambia|botswana|namibia|mozambique)\s*$',
           ''
         )) as name
    from cleaned
),
renamed as (
  select id,
         case when name = 'port elizabeth' then 'gqeberha' else name end as name
    from stripped
)
update public.profiles p
   set city_id = c.id
  from renamed r
  join public.cities c on lower(c.name) = r.name
 where p.id = r.id;

with cleaned as (
  select id,
         lower(btrim(city)) as value
    from public.profiles
   where city_id is null
     and city is not null
     and btrim(city) <> ''
)
update public.profiles p
   set city_id = c.id
  from (
    select id,
           case
             when value like '%south africa%' then 'other (south africa)'
             when value like '%zimbabwe%' then 'other (zimbabwe)'
             when value like '%zambia%' then 'other (zambia)'
             when value like '%botswana%' then 'other (botswana)'
             when value like '%namibia%' then 'other (namibia)'
             when value like '%mozambique%' then 'other (mozambique)'
           end as other_name
      from cleaned
  ) m
  join public.cities c on lower(c.name) = m.other_name
 where p.id = m.id;

alter table public.profiles drop column city;
