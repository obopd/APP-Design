-- Planner: Study mode (Anki-style flashcards).
-- Run once in Supabase → SQL Editor, after setup.sql. Safe to run again.
--
-- study_items    decks, deck option presets, note types, notes and cards (one row each)
-- study_reviews  every answer given (Again / Hard / Good / Easy): stats and card history
-- study-media    (Storage bucket) the cards' images, sounds and videos
--
-- Private to each account: only the owner can read or write their rows.
-- updated_at / synced_at are set by the server on every write; the app uses them to
-- download only what changed since it last looked.

create table if not exists public.study_items (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null check (char_length(id) between 1 and 64),
  kind       text not null check (kind in ('deck', 'preset', 'notetype', 'note', 'card')),
  data       jsonb not null default '{}'::jsonb,
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint study_items_size check (pg_column_size(data) < 262144)
);
create index if not exists study_items_changed on public.study_items (user_id, updated_at);

create table if not exists public.study_reviews (
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id        text not null check (char_length(id) between 1 and 64),
  card_id   text not null,
  data      jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint study_reviews_size check (pg_column_size(data) < 4096)
);
create index if not exists study_reviews_changed on public.study_reviews (user_id, synced_at);

-- The server's clock, not the phone's, decides what counts as "changed since".
create or replace function public.study_touch() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'study_items' then new.updated_at := clock_timestamp();
  else new.synced_at := clock_timestamp(); end if;
  new.user_id := auth.uid();
  return new;
end $$;
drop trigger if exists study_items_touch on public.study_items;
create trigger study_items_touch before insert or update on public.study_items
  for each row execute function public.study_touch();
drop trigger if exists study_reviews_touch on public.study_reviews;
create trigger study_reviews_touch before insert or update on public.study_reviews
  for each row execute function public.study_touch();

alter table public.study_items enable row level security;
alter table public.study_reviews enable row level security;

drop policy if exists "own study items" on public.study_items;
create policy "own study items" on public.study_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own study reviews" on public.study_reviews;
create policy "own study reviews" on public.study_reviews for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.study_items, public.study_reviews from anon;
grant select, insert, update, delete on public.study_items, public.study_reviews to authenticated;

-- Card images / sounds / videos: a private Storage bucket, one folder per person
-- (<user id>/<file>). Only the owner can see, add, change or delete their files.
insert into storage.buckets (id, name, public, file_size_limit)
values ('study-media', 'study-media', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

-- Each person may keep up to 300 MB of card media, so a few big decks can't fill the free
-- project's 1 GB for everyone (a file over the limit is refused and stays on the phone).
create or replace function public.study_media_used() returns bigint
  language sql stable security definer set search_path = public as $$
  select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects
  where bucket_id = 'study-media' and name like (select auth.uid())::text || '/%'
$$;
revoke execute on function public.study_media_used() from public, anon;
grant execute on function public.study_media_used() to authenticated;
drop policy if exists "study media: own" on storage.objects;
create policy "study media: own" on storage.objects for all to authenticated
  using (bucket_id = 'study-media' and split_part(name, '/', 1) = (select auth.uid())::text)
  with check (bucket_id = 'study-media' and split_part(name, '/', 1) = (select auth.uid())::text
    and public.study_media_used() < 300 * 1024 * 1024);

-- Deleted items are kept as small markers so other devices learn about the delete;
-- after 90 days every device has seen them, so they're cleared out nightly.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'study-tombstones';
    perform cron.schedule('study-tombstones', '17 4 * * *',
      $q$delete from public.study_items where deleted and updated_at < now() - interval '90 days'$q$);
  end if;
end $$;
