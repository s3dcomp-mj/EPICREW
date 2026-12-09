-- EPICREW 클라우드 저장 설정 (Supabase > SQL Editor에 통째로 붙여넣고 Run)
-- 여러 번 실행해도 안전합니다.

-- 1) 데이터 표: 사용자별 "키 → 값" 저장
create table if not exists public.epicrew_kv (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  key        text        not null,
  value      text,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- 1-1) 로그인한 사용자 역할이 표를 쓸 수 있게 허락
--      (프로젝트를 만들 때 "Grant API access to new tables automatically"가 꺼져 있으면 이 줄이 꼭 필요합니다)
grant select, insert, update, delete on public.epicrew_kv to authenticated;

-- 2) 보안: 로그인한 본인 행만 읽고 쓸 수 있게 (RLS)
alter table public.epicrew_kv enable row level security;
drop policy if exists "epicrew_kv own rows" on public.epicrew_kv;
create policy "epicrew_kv own rows" on public.epicrew_kv
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3) 이미지 보관함(비공개 버킷)
insert into storage.buckets (id, name, public)
values ('epicrew', 'epicrew', false)
on conflict (id) do nothing;

-- 4) 보안: 버킷 안에서 "내 사용자 ID 폴더"만 읽고 쓸 수 있게
drop policy if exists "epicrew files select" on storage.objects;
drop policy if exists "epicrew files insert" on storage.objects;
drop policy if exists "epicrew files update" on storage.objects;
drop policy if exists "epicrew files delete" on storage.objects;
create policy "epicrew files select" on storage.objects for select to authenticated
  using (bucket_id = 'epicrew' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "epicrew files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'epicrew' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "epicrew files update" on storage.objects for update to authenticated
  using (bucket_id = 'epicrew' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'epicrew' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "epicrew files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'epicrew' and (storage.foldername(name))[1] = (select auth.uid())::text);
