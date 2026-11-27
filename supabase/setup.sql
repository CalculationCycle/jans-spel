-- Fotolagret för Jans spel. Klistra in i Supabase SQL Editor.
-- Byt BYT-MIG mot en egen familjekod innan du kör.

create table public.foton (
  id bigint generated always as identity primary key,
  version int not null,
  av text not null,
  tagen timestamptz not null default now(),
  bild text not null
);
alter table public.foton enable row level security;
create policy "alla far titta" on public.foton for select using (true);

create table public.hemligt (kod text primary key);
alter table public.hemligt enable row level security;
insert into public.hemligt values ('BYT-MIG');

create function public.spara_foto(p_kod text, p_version int, p_av text, p_bild text)
returns bigint language plpgsql security definer set search_path = public as $$
declare nytt bigint;
begin
  if not exists (select 1 from hemligt where kod = p_kod) then
    raise exception 'Fel familjekod';
  end if;
  if length(p_bild) > 1500000 then
    raise exception 'Bilden ar for stor';
  end if;
  insert into foton (version, av, bild) values (p_version, p_av, p_bild) returning id into nytt;
  return nytt;
end $$;

create function public.ta_bort_foto(p_kod text, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from hemligt where kod = p_kod) then
    raise exception 'Fel familjekod';
  end if;
  delete from foton where id = p_id;
end $$;

grant select on public.foton to anon;
grant execute on function public.spara_foto(text, int, text, text) to anon;
grant execute on function public.ta_bort_foto(text, bigint) to anon;
