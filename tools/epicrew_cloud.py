#!/usr/bin/env python3
"""EPICREW 클라우드(Supabase) 데이터를 읽고 쓰는 도구 — Claude가 대화 중에 작품을 직접 만들 때 쓴다.

앱(js/cloud.js)과 같은 표(epicrew_kv)·같은 키 형식을 쓰므로, 여기서 쓴 내용은
앱을 새로고침하면(또는 앱이 열려 있으면 "불러올까요?"를 거쳐) 그대로 보인다.

필요한 환경 변수 (코드·저장소에 넣지 말 것. 클라우드 환경 설정에서 입력):
  EPICREW_SUPABASE_URL   예) https://xxxx.supabase.co
  EPICREW_SUPABASE_KEY   publishable(sb_publishable_...) 또는 anon 키. secret/service_role 키는 쓰지 말 것
  EPICREW_EMAIL          앱에서 로그인하는 Supabase 사용자 이메일
  EPICREW_PASSWORD       그 비밀번호

사용법:
  python3 tools/epicrew_cloud.py status                 # 로그인 확인 + 저장된 키 목록
  python3 tools/epicrew_cloud.py projects               # 작품 목록
  python3 tools/epicrew_cloud.py project <id>           # 작품 내용(JSON) 출력
  python3 tools/epicrew_cloud.py save-project <file>    # 작품 저장(새로 만들기/덮어쓰기). file은 작품 JSON, "id"가 없으면 새로 만듦
  python3 tools/epicrew_cloud.py get <key>
  python3 tools/epicrew_cloud.py put <key> <file>

작품 JSON 형식(앱의 projectPayload와 같음):
  {"id": "선택", "projectTitle": "...", "projectMeta": {"logline": "", "genre": "", ...},
   "scenarios": [{"id": "doc1", "name": "", "text": "S#1. ...", "scenes": [], "cutsByScene": {}}],
   "activeId": "doc1", "trash": [], "projectCast": {"chars": [], "rels": [], "relpos": {}}, "projectLocs": {"locs": []}}
"""
import json, os, random, string, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

TABLE, PIDX_KEY, PDATA_PREFIX = "epicrew_kv", "epicrew_projects.v1", "epicrew_project."


def env(name):
    v = os.environ.get(name, "").strip()
    if not v:
        sys.exit(f"환경 변수 {name} 가 없습니다. 클라우드 환경 설정에서 추가하세요.")
    return v


BASE = None
KEY = None
TOKEN = None
UID = None


def http(method, path, body=None, headers=None):
    h = {"apikey": KEY}
    if TOKEN:
        h["Authorization"] = "Bearer " + TOKEN
    if body is not None:
        h["Content-Type"] = "application/json"
        body = json.dumps(body).encode()
    h.update(headers or {})
    req = urllib.request.Request(BASE + path, data=body, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            t = r.read().decode()
            return json.loads(t) if t else None
    except urllib.error.HTTPError as e:
        sys.exit(f"요청 실패 {e.code} {method} {path.split('?')[0]}: {e.read().decode()[:300]}")


def login():
    global BASE, KEY, TOKEN, UID
    BASE, KEY = env("EPICREW_SUPABASE_URL").rstrip("/"), env("EPICREW_SUPABASE_KEY")
    r = http("POST", "/auth/v1/token?grant_type=password", {"email": env("EPICREW_EMAIL"), "password": env("EPICREW_PASSWORD")})
    TOKEN, UID = r["access_token"], r["user"]["id"]


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def get(key):
    rows = http("GET", f"/rest/v1/{TABLE}?select=value&key=eq.{urllib.parse.quote(key, safe='')}")
    return rows[0]["value"] if rows else None


def put(key, value):
    http("POST", f"/rest/v1/{TABLE}?on_conflict=user_id,key",
         [{"user_id": UID, "key": key, "value": value, "updated_at": now_iso()}],
         {"Prefer": "resolution=merge-duplicates,return=minimal"})


def new_id():
    return "p" + format(int(time.time() * 1000), "x") + "".join(random.choices(string.ascii_lowercase + string.digits, k=4))


def save_project(d):
    pid = d.pop("id", None) or new_id()
    d.setdefault("scenarios", [{"id": "doc1", "name": "", "text": "", "scenes": [], "cutsByScene": {}}])
    d.setdefault("activeId", d["scenarios"][0]["id"])
    d.setdefault("trash", [])
    d.setdefault("projectTitle", "")
    d.setdefault("projectMeta", {})
    d.setdefault("projectCast", {"chars": [], "rels": [], "relpos": {}})
    d.setdefault("projectLocs", {"locs": []})
    put(PDATA_PREFIX + pid, json.dumps(d, ensure_ascii=False))
    idx = json.loads(get(PIDX_KEY) or "null") or {"active": None, "items": []}
    ms = int(time.time() * 1000)
    it = next((x for x in idx["items"] if x.get("id") == pid), None)
    if not it:
        it = {"id": pid, "createdAt": ms}
        idx["items"].append(it)
    meta = d.get("projectMeta") or {}
    it.update({"title": d.get("projectTitle", "").strip(), "logline": (meta.get("logline") or "").strip(),
               "genre": (meta.get("genre") or "").strip(), "empty": False, "updatedAt": ms})
    if not idx.get("active"):
        idx["active"] = pid
    put(PIDX_KEY, json.dumps(idx, ensure_ascii=False))
    return pid


def main(a):
    if not a:
        sys.exit(__doc__)
    login()
    cmd = a[0]
    if cmd == "status":
        rows = http("GET", f"/rest/v1/{TABLE}?select=key,updated_at&order=key")
        print(f"로그인 OK (user {UID[:8]}…), 저장된 키 {len(rows)}개")
        for r in rows:
            print(" ", r["updated_at"], r["key"])
    elif cmd == "projects":
        idx = json.loads(get(PIDX_KEY) or "null") or {"items": []}
        for it in idx["items"]:
            print(it.get("id"), "|", it.get("title") or "(제목 없음)", "|", it.get("genre", ""), "|", it.get("logline", ""))
    elif cmd == "project":
        print(get(PDATA_PREFIX + a[1]) or "없음")
    elif cmd == "save-project":
        print("저장한 작품 id:", save_project(json.load(open(a[1], encoding="utf-8"))))
    elif cmd == "get":
        print(get(a[1]))
    elif cmd == "put":
        put(a[1], open(a[2], encoding="utf-8").read())
        print("저장했습니다:", a[1])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
