-- EPICREW 자동 실행 설정 (선택). '전달하기'를 누르면 내 Claude 예약 작업이 바로 시작되게 한다.
-- 준비: claude.ai/code/routines 에서 예약 작업에 API 트리거를 추가하고 토큰을 만든다(토큰은 한 번만 보인다).
-- 사용법: 아래 두 줄의 '여기에…' 글자만 바꾼 뒤 Supabase > SQL Editor에 통째로 붙여넣고 Run.
-- 토큰은 Supabase의 비밀 보관함(Vault)에 저장된다. 다시 실행하면 새 값으로 바뀐다.
-- ★ 토큰을 적은 파일을 GitHub에 올리거나 대화창에 붙여넣지 말 것.
do $setup$
declare
  fire_url text := '여기에 Fire URL';
  token    text := '여기에 토큰';
  k text; v text; sid uuid;
begin
  fire_url := trim(fire_url); token := trim(token);
  if fire_url !~ '^https://api\.anthropic\.com/v1/claude_code/routines/[A-Za-z0-9_-]+/fire$' then
    raise exception 'Fire URL이 올바르지 않아요. https://api.anthropic.com/… /fire 모양이어야 해요.';
  end if;
  if token !~ '^sk-ant-[A-Za-z0-9_-]+$' then
    raise exception '토큰을 붙여넣지 않았거나 모양이 달라요. sk-ant- 로 시작해야 해요.';
  end if;
  foreach k in array array['epicrew_run_url', 'epicrew_run_token'] loop
    v := case k when 'epicrew_run_url' then fire_url else token end;
    select id into sid from vault.secrets where name = k;
    if sid is null then perform vault.create_secret(v, k); else perform vault.update_secret(sid, v); end if;
  end loop;
end $setup$;

create extension if not exists pg_net with schema extensions;

-- 예약 작업을 시작한다. 이 창고의 주인(가장 먼저 만든 로그인 계정)만 부를 수 있다. 돌려주는 값 = 요청 번호.
create or replace function public.epicrew_run_claude()
returns bigint language plpgsql security definer set search_path = '' as $$
declare u text; t text;
begin
  if auth.uid() is null or auth.uid() is distinct from (select id from auth.users order by created_at limit 1) then
    raise exception '이 창고의 주인만 쓸 수 있어요.';
  end if;
  select decrypted_secret into u from vault.decrypted_secrets where name = 'epicrew_run_url';
  select decrypted_secret into t from vault.decrypted_secrets where name = 'epicrew_run_token';
  if u is null or t is null then raise exception '자동 실행이 아직 설정되지 않았어요.'; end if;
  return net.http_post(
    url := u, body := '{}'::jsonb,
    headers := jsonb_build_object('Authorization', 'Bearer ' || t, 'Content-Type', 'application/json', 'anthropic-version', '2023-06-01'),
    timeout_milliseconds := 15000);
end $$;

-- 시작됐는지 확인한다. 아직이면 null, 끝나면 {status, url(진행을 볼 수 있는 대화 주소), error}.
create or replace function public.epicrew_run_result(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; b jsonb;
begin
  if auth.uid() is null or auth.uid() is distinct from (select id from auth.users order by created_at limit 1) then
    raise exception '이 창고의 주인만 쓸 수 있어요.';
  end if;
  select status_code, content, error_msg, timed_out into r from net._http_response where id = p_id;
  if not found then return null; end if;
  begin b := r.content::jsonb; exception when others then b := null; end;
  return jsonb_build_object('status', r.status_code, 'url', b->>'claude_code_session_url',
    'error', coalesce(b->'error'->>'message', r.error_msg, case when r.timed_out then 'timeout' end));
end $$;

revoke all on function public.epicrew_run_claude() from public, anon;
revoke all on function public.epicrew_run_result(bigint) from public, anon;
grant execute on function public.epicrew_run_claude() to authenticated;
grant execute on function public.epicrew_run_result(bigint) to authenticated;
notify pgrst, 'reload schema';
