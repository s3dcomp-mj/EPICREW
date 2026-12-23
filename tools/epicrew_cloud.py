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
      ★ project 출력에는 "id"가 없음 → 기존 작품을 고쳐 덮어쓸 때는 JSON에 "id": "<작품 id>"를 꼭 넣을 것(빠지면 복사본이 새로 생김)
  python3 tools/epicrew_cloud.py get <key>
  python3 tools/epicrew_cloud.py put <key> <file>

"Claude에게 맡기기" 할 일 (사용자가 앱 '할 일 목록'에서 전달하기를 누르고 대화창에 "EPICREW 할 일 처리해줘 (N개 …)"를 붙여넣었을 때):
  python3 tools/epicrew_cloud.py tasks                  # 대기 중인 할 일 목록, 처리 순서대로 (--all 이면 담기만 한 것·끝난 것도)
  python3 tools/epicrew_cloud.py tasks --full           # 대기 중인 할 일 전부를 내용까지 한 번에 출력 (여러 개를 한꺼번에 처리할 때)
  python3 tools/epicrew_cloud.py task <id>              # 할 일 전체: guide(지침) · prompt(입력) · output(결과 형식)
  python3 tools/epicrew_cloud.py task-done <id> <file>  # 결과 JSON 파일을 넣고 완료 표시 → 앱이 자동으로 작품에 넣음
  python3 tools/epicrew_cloud.py task-fail <id> <이유>   # 처리할 수 없을 때 이유와 함께 실패 표시
  python3 tools/epicrew_cloud.py task-done <id> <file> --credits <크레딧 file>   # 그림·영상을 만드느라 Higgsfield 크레딧을 썼으면 함께 적기
  python3 tools/epicrew_cloud.py credit-add <작품 id> <크레딧 file>   # 할 일 없이(대화에서 바로) 만들며 쓴 크레딧 적기
  python3 tools/epicrew_cloud.py look <작품 id> [--send 1,3]   # 적용 룩의 영문 문장·참고 이미지(아래 ★ 룩 참고 이미지)
  python3 tools/epicrew_cloud.py credits <작품 id>       # 작품에 적힌 크레딧 합계
  ★ 크레딧: 작품에 쓰려고 만든 것은 버린 것·다시 만든 것까지 모두 적는다(대시보드의 '크레딧' 칸에 보임).
    file = [{"id": "생성 job id", "n": 쓴 크레딧, "kind": "image|video|audio", "docId": "", "sceneId": "", "ts": 밀리초}] — id·n·kind 필수.
    docId·sceneId는 장면을 알 때만(할 일이면 그 할 일의 장면이 기본값, 장면과 상관없으면 "sceneId": ""). 같은 id는 두 번 적어도 한 번만 센다.
    쓴 크레딧은 Higgsfield transactions에서 만든 시각이 같은 줄을 본다(돌려받은 실패분은 빼기). 짐작한 값은 "approx": true.
  처리 순서: tasks --full → 할 일마다 guide 지침대로 prompt를 처리해 output 형식의 JSON 파일을 만든다 → 하나씩 task-done.
  memo(사용자 추가 요청)가 있으면 guide보다 우선해서 반영한다. 종류: cuts(결과=컷 배열 또는 {look,cuts}), scenes(장면 분석, 결과=장면 배열),
  split(컷 하나 나누기, 결과=새 컷 배열), frames(컷 그림, 결과=[{"cut": 번호, "svg": "<svg…>"}] — 항목에 "(프롬프트 새로 쓰기)" 표시가 있는 컷은 바뀐 컷 내용으로 영어 그림 프롬프트를 먼저 새로 쓰고 그걸로 그린 뒤 "prompt"도 함께 넣음),
  imgprompts(컷별 스토리보드 그림 프롬프트, 영어, 결과=[{"cut": 번호, "prompt": "English prompt"}]),
  sceneinfo(새 장면 정리, 결과={title,summary,description,characters,location}),
  draft(새 작품 스토리 초안, 결과={"text": 본문} — withScenes면 "scenes" 배열도),
  asset(자산 화면의 인물·장소 시트 묘사, 결과={"prompt": "한국어 2~4문장 묘사"} — 앱이 그 인물/장소의 묘사 칸에 넣음), note(결과={"reply": 글} — 컷을 만들거나 고치는 요청이면 "cuts": [{"cut": 번호, imgPrompt/prompt/description… 바꿀 칸}] 도 함께, 앱이 그 장면 컷에 바로 넣음).
  ★ 컷을 바꿔 달라는 요청(예: "풀샷으로 변경해줘")은 프롬프트만 고치고 끝내지 않는다: 그 컷에 그림이 있으면 먼저 사용자에게 "그림도 새로 만들까요?"를 묻고
    (요청에 이미 그림/이미지라는 말이 있으면 묻지 않고 만듦), 만들면 note 결과 컷 항목에 "svg"(새 그림, 밖에서 만든 그림은 <svg><image href=data:…/></svg>로 감쌈),
    그대로 두면 "keepImage": true. 둘 다 없으면 앱이 할 일 목록에서 사용자에게 다시 물음.
  ★ 잠긴 컷(할 일 locks, 앱 컷 그림 위 자물쇠): 바꾸기 전에 사용자에게 한 번 더 확인 → 허락하면 결과 항목에 "confirmed": true (lockOk에 있는 컷은 앱에서 이미 확인함).
    Claude가 frames 등 할 일을 직접 써 넣을 때도 같음(할 일에 "lockOk": [컷 번호] 또는 항목 "confirmed": true). 꺼 둔 컷(off)은 사용자가 꺼 둔 것이니 한꺼번에 하는 일에서 뺀다.
  영상 요청(note, vidCuts=[컷 번호]): 컷 그림·인물·장소 시트는 "참고 그림"으로 받아진다. vidNode가 있으면 적힌 컷 전체로 영상 하나를 만들어
  "cut"에 output이 알려 준 번호 하나만 적는다(앱이 그 영상 칸의 새 버전으로 넣음). 만든 영상은 결과에 "vids": [{"cut": 번호, "file": "/경로/영상.mp4"}] 로 넣으면
  task-done이 파일을 올리고 앱이 그 컷의 영상으로 넣는다(50MB 이하).
  끝 그림(endimg, 영상 생성 칸의 마지막 화면): 참고 그림 1(시작 그림)을 고쳐서 만든다. 결과={"file": "/경로/끝그림.jpg", "prompt": "영어 프롬프트"}.
  배경이 시작 그림과 달라지면 영상 중간에 배경이 튀므로 자세·표정만 바꾼다. 영상 요청에 [끝 그림]이 있으면 시작·끝 프레임을 받는 모델로 만들고,
  "아직 그림이 없다"고 적혀 있으면 끝 그림부터 만들어 결과에 "end": {"file": …, "prompt": …} 도 넣는다.
  3D 가이드(guides): 사용자가 앱에서 3D로 잡은 구도·카메라 움직임 영상. /tmp/epicrew-shots/<id>-file-N-3D-C02.mp4 로 받아 경로를 출력한다.
  prompt의 [3D 가이드]대로 구도와 움직임만 따르고 마네킹의 생김새는 쓰지 않는다.
  프롬프트·요청 글의 @이름(또는 (@이름)) = 그 이름의 인물·장소·소품 시트. 앱이 작은 그림으로 보여 주는 표시라 영어 그림 프롬프트를 쓸 때도 묘사 뒤에 (@이름)으로 남긴다.
  그림·영상 모델에 실제로 보낼 때는 @이름을 빼고, 그 시트를 참고 이미지로 넣어 "the woman in reference image 2"처럼 가리킨다.
  화면 캡처 요청(note, target "shot"): 사용자가 Alt+C로 앱 화면 일부를 찍어 보낸 것. task/tasks --full 이 그림을 /tmp/epicrew-shots/<id>.jpg 로
  받아 경로를 출력하니, Read 도구로 그림을 먼저 보고 요청을 처리한다(결과 형식은 note와 같음).
  어셋 파일 요청(note, target "files"): 사용자가 어셋(모든 작품 공용 파일 보관함)의 파일을 할 일 목록에 끌어다 놓은 것.
  task/tasks --full 이 파일을 /tmp/epicrew-shots/<id>-file-N-<이름> 으로 받아 경로를 출력하니 먼저 열어 보고 처리한다(결과 형식은 note와 같음).
  룩 가이드 참고 이미지(cuts·frames·imgprompts, lookRefs): 작품에 적용한 룩의 참고 이미지. /tmp/epicrew-shots/<id>-look-N.jpg 로 받아
  경로를 출력하니 Read로 먼저 보고 색감·조명·렌즈 느낌·질감·인물 표현 방식만 참고한다(내용·구도·인물 생김새·화면비·해상도는 따라 하지 않음). 룩 글은 prompt의 [룩 가이드]에 있다.
  ★ 룩 가이드는 두 묶음(2026-12-17 사용자 결정). 화면비·해상도는 작품 설정([화면비])을 따르고 룩에서 참고하지도 적지도 않는다.
    [항상 같게] 조명 분위기·대비(전체 밝기·명암 대비·검정이 뜨는 정도·빛의 부드러움)·카메라·렌즈(카메라·필름 종류, 아나모픽·구면, 보케, 왜곡)·색 처리·질감·인물 표현·피할 것 → 영문 고정 문장(looks[].en)으로 저장됨.
      영문 고정 문장이 있으면 영어 imgPrompt 본문엔 그 내용을 쓰지 않는다(앱이 복사·생성 때 끝에 글자 그대로 붙임).
      그림을 직접 만들 때(frames SVG, 대화에서 Higgsfield 등)는 컷 imgPrompt 끝에 그 문장을 한 글자도 바꾸지 않고 붙여서 보낸다.
      (작품 JSON: projectMeta.lookId = 적용 룩, projectMeta.looks[].en). 영문이 없으면 한국어를 뜻 그대로 옮긴다.
    [컷에 맞게] 톤앤매너·심도·초점거리 = 기본 방향만(빛의 방향·광원도 컷마다 정하되 위 조명 분위기·대비와 어긋나게 쓰지 않음). 컷마다 시간대·장소·사이즈에 맞춰 그 방향 안에서 영어로 다시 써 imgPrompt 본문에 넣는다.
  ★ 룩 참고 이미지는 그림 모델에도 함께 넣는다(2026-12-23 사용자 결정, 모든 작품의 기본. 글만으로는 대비·조명이 약하게 나옴):
    python3 tools/epicrew_cloud.py look <작품 id>             # 적용 룩의 영문 고정 문장 + 참고 이미지 원본을 받아 경로 출력 → Read로 본다
    python3 tools/epicrew_cloud.py look <작품 id> --send 1,3   # 고른 참고 이미지를 크게 흐려(빛·대비·색만 남김) 올리고 1시간짜리 주소 출력
        → 그림 모델에 참고 이미지로 넣고(Higgsfield면 media_import_url) 프롬프트 맨 끝에 함께 출력되는 "Use reference image N …" 문장을 붙인다.
    흐려서 넣으므로 인물·장소·글자·워터마크가 컷에 옮겨 오지 않는다. 원본을 그대로 넣지 않는다.
    고를 것: 컷의 시간대·밝기와 가장 비슷한 1~2장. 화면 캡처처럼 둘레에 다른 화면(재생 막대 등)이 있으면 --crop 왼쪽,위,오른쪽,아래(0~1)로 그림만 남긴다.
    인물·장소 시트에는 넣지 않는다. [장면 설정]의 빛이 룩과 다르면(예: 회상 장면의 한낮) 넣지 않고 장면을 따른다.
  룩의 피할 것: 영문 고정 문장 끝 "Avoid: …" 줄에 들어 있음. 그림 모델에 네거티브 칸이 있으면 그 줄을 거기에 넣어도 됨.
  lookdesc(룩 가이드 '참고 이미지로 설명 써 줘'): lookRefs(그 룩의 참고 이미지)를 Read로 다 본 뒤
  결과={"camera": 카메라·렌즈, "color": 색 처리(로그·필름 스톡 느낌·계조), "texture": 질감(필름 그레인·선명도·빛 번짐),
  "people": 인물 표현(피부·실사 정도·분장·연기 톤, 사람 없으면 ""), "tone": 톤앤매너(기본 팔레트), "light": 조명 분위기·대비(노출·대비·검정 수준·빛의 부드러움, 가장 구체적으로. 빛의 방향은 쓰지 않음),
  "dof": 심도·초점거리(기본 경향), "avoid": "피할 것(쉼표로 이음)", "en": "영문 고정 문장"}
  — 항목마다 한국어 1~2문장, 무엇이 나오는지·화면비·해상도는 쓰지 않음. 앱이 그 룩의 칸에 넣음(옛 형식 {"desc"}도 받음).
  looken(룩 '영문으로 써 줘'): prompt의 '항상 같게' 한국어를 영어 한 문단(30~100단어, 쉼표로 이은 구, 조명 분위기·대비를 맨 앞에) + 줄 바꿔 "Avoid: …"로.
  특정 장면·시간대·인물·구도·화면비는 쓰지 않음, 뜻을 더하거나 빼지 않음. 결과={"en": "..."}.
  (작품 데이터는 직접 고치지 않는다. 결과는 열려 있는 앱이 받아서 넣는다 — 사용자가 앱에서 고치던 내용과 부딪히지 않게.)

작품 JSON 형식(앱의 projectPayload와 같음):
  {"id": "선택", "projectTitle": "...", "projectMeta": {"logline": "", "genre": "", ...},
   "scenarios": [{"id": "doc1", "name": "", "text": "S#1. ...", "scenes": [], "cutsByScene": {}}],
   "activeId": "doc1", "trash": [], "projectCast": {"chars": [], "rels": [], "relpos": {}}, "projectLocs": {"locs": []}}
"""
import base64, hashlib, json, mimetypes, os, random, string, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

TABLE, PIDX_KEY, PDATA_PREFIX = "epicrew_kv", "epicrew_projects.v1", "epicrew_project."
TASK_PREFIX = "epicrew_task."
CREDIT_PREFIX = "__credits."   # __credits.<작품 id>.<묶음>. "__"로 시작하는 키는 앱의 자동 동기화가 건드리지 않아 작품 저장과 부딪히지 않는다
CREDIT_KINDS = ("image", "video", "audio")
BUCKET = "epicrew"
CUT_KEYS = ("number", "shot", "camera", "description", "dialogue", "audio", "duration", "prompt")
NOTE_CUT_FIELDS = ("imgPrompt", "prompt", "description", "shot", "camera", "dialogue", "audio", "duration")
NOTE_CUTS_HINT = ("요청이 컷 내용을 만들거나 고치는 일(그림 프롬프트·영상 프롬프트·컷 설명·대사 등)이면 reply와 함께 "
                  '"cuts": [{"cut": 컷 번호, 바꿀 칸만}] 도 내라. 칸: imgPrompt(영어 그림 프롬프트), prompt(한국어 영상 프롬프트), '
                  "description, shot, camera, dialogue, audio, duration. 앱이 [앱 위치] 장면(다른 장면이면 \"sceneId\")의 컷에 바로 넣는다.")

NOTE_IMG_HINT = ("컷 그림에 보이는 것(사이즈·구도·인물·행동·장소·조명 등)을 바꾸는 요청이고 그 컷에 그림이 있으면 프롬프트만 바꾸고 끝내지 않는다. "
                 "결과를 내기 전에 사용자에게 '그림도 새로 만들까요?'를 묻고(요청에 이미 그림·이미지 말이 있으면 묻지 않고 만듦), "
                 "만들면 그 컷 항목에 \"svg\"(새 그림), 그대로 두면 \"keepImage\": true 를 넣는다.")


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


def list_tasks():
    rows = http("GET", f"/rest/v1/{TABLE}?select=key,value&key=like.{urllib.parse.quote(TASK_PREFIX, safe='')}*")
    out = []
    for r in rows or []:
        try:
            t = json.loads(r["value"])
            if isinstance(t, dict) and t.get("id"):
                out.append(t)
        except Exception:
            pass
    return sorted(out, key=lambda t: (t.get("sentAt") or 9e15, t.get("order") or 0, t.get("createdAt", 0)))


def load_task(tid):
    v = get(TASK_PREFIX + tid)
    if not v:
        sys.exit(f"할 일 {tid} 를 찾을 수 없습니다(앱에서 취소했을 수 있음).")
    return json.loads(v)


def check_result(t, res):
    """작업 종류별 결과 형식 확인. 앱이 받아서 바로 넣을 수 있는 모양인지 본다."""
    if t.get("kind") == "scenes":
        sc = res if isinstance(res, list) else (res or {}).get("scenes")
        if not isinstance(sc, list) or not sc:
            sys.exit("장면 분석 결과는 비어 있지 않은 JSON 배열이어야 합니다.")
        for i, x in enumerate(sc):
            if not isinstance(x, dict) or not str(x.get("title") or "").strip():
                sys.exit(f"{i + 1}번째 장면에 title(슬러그라인)이 없습니다.")
            if not str(x.get("startText") or "").strip():
                print(f"참고: {i + 1}번째 장면에 startText가 없어 편집기에서 위치 표시가 안 될 수 있습니다.")
        return len(sc)
    if t.get("kind") in ("cuts", "split"):
        cuts = res if isinstance(res, list) else (res or {}).get("cuts")
        if not isinstance(cuts, list) or not cuts:
            sys.exit("컷 결과는 JSON 배열이거나 {\"look\": \"...\", \"cuts\": [...]} 이어야 하고 비어 있으면 안 됩니다.")
        for i, c in enumerate(cuts):
            if not isinstance(c, dict):
                sys.exit(f"{i + 1}번째 컷이 객체가 아닙니다.")
            missing = [k for k in ("description", "prompt") if not str(c.get(k) or "").strip()]
            if missing:
                sys.exit(f"{i + 1}번째 컷에 {', '.join(missing)} 가 비어 있습니다.")
            extra = [k for k in c if k not in CUT_KEYS]
            if extra:
                print(f"참고: {i + 1}번째 컷의 {extra} 는 앱이 쓰지 않는 칸이라 버려집니다.")
        return len(cuts)
    if t.get("kind") == "frames":
        arr = res if isinstance(res, list) else (res or {}).get("frames")
        if not isinstance(arr, list) or not arr:
            sys.exit('그림 결과는 [{"cut": 번호, "svg": "<svg ...>...</svg>"}, ...] 배열이어야 합니다.')
        want = {str(x.get("number")) for x in t.get("items") or []}
        for i, x in enumerate(arr):
            if not isinstance(x, dict) or "<svg" not in str(x.get("svg") or "").lower():
                sys.exit(f"{i + 1}번째 항목에 svg가 없습니다.")
            if str(x.get("cut")) not in want:
                sys.exit(f"{i + 1}번째 항목의 cut 번호 {x.get('cut')} 는 이 할 일의 컷({', '.join(sorted(want))})이 아닙니다.")
        return len(arr)
    if t.get("kind") == "imgprompts":
        arr = res if isinstance(res, list) else (res or {}).get("prompts")
        if not isinstance(arr, list) or not arr:
            sys.exit('그림 프롬프트 결과는 [{"cut": 번호, "prompt": "English prompt"}, ...] 배열이어야 합니다.')
        want = {str(x.get("number")) for x in t.get("items") or []}
        for i, x in enumerate(arr):
            if not isinstance(x, dict) or not str(x.get("prompt") or "").strip():
                sys.exit(f"{i + 1}번째 항목에 prompt가 없습니다.")
            if str(x.get("cut")) not in want:
                sys.exit(f"{i + 1}번째 항목의 cut 번호 {x.get('cut')} 는 이 할 일의 컷({', '.join(sorted(want))})이 아닙니다.")
        return len(arr)
    if t.get("kind") == "sceneinfo":
        if not isinstance(res, dict) or not str(res.get("title") or res.get("summary") or "").strip():
            sys.exit('장면 정리 결과는 {"title": "S#1. 장소 / 시간", "summary": ..., ...} 객체여야 합니다.')
        return None
    if t.get("kind") == "sceneset":
        arr = res if isinstance(res, list) else (res or {}).get("scenes") if isinstance(res, dict) else None
        need = {str(x.get("number")): x.get("need") or [] for x in t.get("items") or []}
        if not isinstance(arr, list) or not arr:
            sys.exit('장면 설정 결과는 [{"scene": 번호, "lighting": "...", ...}, ...] 배열이어야 합니다.')
        for x in arr:
            no = str(x.get("scene")) if isinstance(x, dict) else ""
            if no not in need:
                sys.exit(f"scene 번호 {no} 는 이 할 일의 장면({', '.join(need)})이 아닙니다.")
            miss = [k for k in need[no] if not str(x.get(k) or "").strip()]
            if miss:
                sys.exit(f"장면 {no}에 {', '.join(miss)} 가 비어 있습니다.")
        return len(arr)
    if t.get("kind") == "draft":
        if not isinstance(res, dict) or not str(res.get("text") or "").strip():
            sys.exit('초안 결과는 {"text": "본문"} 객체여야 합니다.')
        if t.get("withScenes") and not isinstance(res.get("scenes"), list):
            print("참고: 장면 분할도 요청된 할 일인데 scenes 배열이 없습니다.")
        return None
    if t.get("kind") == "asset":
        if not isinstance(res, dict) or not str(res.get("prompt") or "").strip():
            sys.exit('자산 묘사 결과는 {"prompt": "묘사"} 객체여야 합니다.')
        return None
    if t.get("kind") == "assetimg":
        arr = (res or {}).get("imgs") if isinstance(res, dict) and isinstance(res.get("imgs"), list) else [res]
        ok = [x for x in arr if isinstance(x, dict) and str(x.get("img") or "").startswith("data:image/")]
        if not ok:
            sys.exit('자산 그림 결과는 {"img": "data:image/jpeg;base64,...", "prompt": "영어 프롬프트", "site": "모델"} 또는 {"imgs": [...]} 이어야 합니다.')
        return len(ok)
    if t.get("kind") == "endimg":
        embed_img(res)
        return None
    if t.get("kind") == "lookdesc":
        keys = ("tone", "light", "dof", "camera", "color", "texture", "people", "desc", "avoid", "en")
        if not isinstance(res, dict) or not any(str(res.get(k) or "").strip() for k in keys):
            sys.exit('룩 설명 결과는 {"camera", "color", "texture", "people", "tone", "light", "dof", "avoid", "en"} 객체여야 합니다.')
        return None
    if t.get("kind") == "looken":
        if not isinstance(res, dict) or not str(res.get("en") or "").strip():
            sys.exit('룩 영문 결과는 {"en": "영문 고정 문장"} 객체여야 합니다.')
        return None
    if t.get("kind") == "note":
        if not isinstance(res, dict) or not str(res.get("reply") or "").strip():
            sys.exit('요청(note) 결과는 {"reply": "사용자에게 보여 줄 글"} 이어야 합니다.')
        vids = res.get("vids")
        if vids is not None:
            if not isinstance(vids, list) or not vids or any(not isinstance(v, dict) or v.get("cut") is None or not os.path.isfile(str(v.get("file") or "")) for v in vids):
                sys.exit('vids는 [{"cut": 번호, "file": "있는 영상 파일 경로"}, ...] 배열이어야 합니다.')
            for v in vids:
                if not (mimetypes.guess_type(v["file"])[0] or "").startswith("video/") or os.path.getsize(v["file"]) > 50 * 1024 * 1024:
                    sys.exit(f"{v['file']} 는 50MB 이하의 영상 파일(mp4·mov·webm)이어야 합니다.")
        if res.get("end") is not None:
            embed_img(res["end"])
        cuts = res.get("cuts")
        if cuts is None:
            return len(vids) if vids else None
        if not isinstance(cuts, list) or not cuts:
            sys.exit('cuts는 [{"cut": 번호, "imgPrompt": ...}, ...] 배열이어야 합니다(컷을 안 바꾸면 빼세요).')
        if not (res.get("sceneId") or t.get("sceneId")):
            sys.exit("이 요청에는 장면 위치가 없어 cuts를 넣을 수 없습니다. sceneId를 함께 넣거나 cuts를 빼세요.")
        for i, x in enumerate(cuts):
            if not isinstance(x, dict) or x.get("cut") is None:
                sys.exit(f"cuts {i + 1}번째 항목에 cut(컷 번호)이 없습니다.")
            fields = [k for k in x if k in NOTE_CUT_FIELDS]
            if not fields:
                sys.exit(f"cuts {i + 1}번째 항목에 바꿀 칸이 없습니다({', '.join(NOTE_CUT_FIELDS)} 중).")
            extra = [k for k in x if k not in NOTE_CUT_FIELDS and k != "cut"]
            if extra:
                print(f"참고: cuts {i + 1}번째 항목의 {extra} 는 앱이 쓰지 않는 칸이라 버려집니다.")
        return len(cuts)
    return None


def embed_img(r):
    """끝 그림 결과의 file을 앱이 읽을 data URL(img)로 바꾼다."""
    path = str(r.get("file") or "") if isinstance(r, dict) else ""
    kind = mimetypes.guess_type(path)[0] or ""
    if not os.path.isfile(path) or kind not in ("image/jpeg", "image/png", "image/webp") or os.path.getsize(path) > 5 * 1024 * 1024:
        sys.exit('끝 그림은 {"file": "있는 그림 파일 경로(jpg·png·webp, 5MB 이하)", "prompt": "영어 프롬프트"} 여야 합니다.')
    with open(path, "rb") as f:
        r["img"] = f"data:{kind};base64," + base64.b64encode(f.read()).decode()
    del r["file"]


def upload_vids(res):
    """결과 vids의 파일을 Storage에 올리고 앱이 읽을 참조(epicrew-img:…)로 바꾼다."""
    for v in (res.get("vids") or []) if isinstance(res, dict) else []:
        path = v.pop("file")
        with open(path, "rb") as f:
            data = f.read()
        name = os.path.basename(path)
        obj = f"{UID}/{hashlib.sha256(data).hexdigest()[:32]}.{name.rsplit('.', 1)[-1].lower()}"
        req = urllib.request.Request(f"{BASE}/storage/v1/object/{BUCKET}/{obj}", data=data, method="POST",
                                     headers={"apikey": KEY, "Authorization": "Bearer " + TOKEN, "Content-Type": mimetypes.guess_type(name)[0], "x-upsert": "true"})
        try:
            urllib.request.urlopen(req, timeout=180).close()
        except urllib.error.HTTPError as e:
            sys.exit(f"영상 올리기 실패 {e.code}: {e.read().decode()[:300]}")
        v.update({"data": "epicrew-img:" + obj, "name": v.get("name") or name, "size": len(data)})


SHOT_DIR = "/tmp/epicrew-shots"


def fetch_shot(t):
    """화면 캡처 할 일(target "shot")의 그림을 받아 파일로 저장하고 경로를 돌려준다."""
    return fetch_img(t.get("shot") or "", t["id"] + ".jpg")


def fetch_img(v, name):
    """할 일 속 그림(epicrew-img: 참조 또는 data:image)을 /tmp/epicrew-shots/<name> 로 저장하고 경로를 돌려준다."""
    os.makedirs(SHOT_DIR, exist_ok=True)
    out = os.path.join(SHOT_DIR, name)
    if v.startswith("epicrew-img:"):
        req = urllib.request.Request(f"{BASE}/storage/v1/object/authenticated/{BUCKET}/{v[len('epicrew-img:'):]}",
                                     headers={"apikey": KEY, "Authorization": "Bearer " + TOKEN})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
        except urllib.error.HTTPError as e:
            return f"(그림을 받지 못함: {e.code})"
    elif v.startswith("data:image/"):
        import base64
        data = base64.b64decode(v.split(",", 1)[1])
    else:
        return "(그림 없음)"
    with open(out, "wb") as f:
        f.write(data)
    return out


LOOK_REF_LINE = ("Use reference image {n} only as a lighting and tone reference: match its overall exposure, contrast, black level, softness of light "
                 "and color grade. Do not copy its people, place, objects, composition or blur; render this scene in normal detail.")


def mood_plate(path, crop=None):
    """룩 참고 이미지를 크게 흐려 빛·대비·색만 남긴 JPEG으로 만든다(인물·장소·글자·워터마크가 컷에 옮겨 오지 않게)."""
    from PIL import Image, ImageFilter   # 이 기능에서만 필요
    im = Image.open(path).convert("RGB")
    if crop:
        im = im.crop(tuple(round(v * s) for v, s in zip(crop, (im.width, im.height) * 2)))
    im.thumbnail((1280, 1280))
    out = os.path.splitext(path)[0] + "-mood.jpg"
    im.filter(ImageFilter.GaussianBlur(max(im.size) * 0.02)).save(out, quality=90)
    return out


def upload_signed(path):
    """그림을 Storage에 올리고(같은 그림은 한 번만 쌓임) 1시간 동안 열리는 주소를 돌려준다."""
    with open(path, "rb") as f:
        data = f.read()
    obj = f"{UID}/{hashlib.sha256(data).hexdigest()[:32]}.jpg"
    req = urllib.request.Request(f"{BASE}/storage/v1/object/{BUCKET}/{obj}", data=data, method="POST",
                                 headers={"apikey": KEY, "Authorization": "Bearer " + TOKEN, "Content-Type": "image/jpeg", "x-upsert": "true"})
    try:
        urllib.request.urlopen(req, timeout=60).close()
    except urllib.error.HTTPError as e:
        sys.exit(f"그림 올리기 실패 {e.code}: {e.read().decode()[:300]}")
    return BASE + "/storage/v1" + http("POST", f"/storage/v1/object/sign/{BUCKET}/{obj}", {"expiresIn": 3600})["signedURL"]


def show_look(pid, send=None, crop=None):
    meta = (json.loads(get(PDATA_PREFIX + pid) or "null") or {}).get("projectMeta") or {}
    look = next((x for x in meta.get("looks") or [] if x.get("id") == meta.get("lookId")), None)
    if not look:
        print("이 작품에는 적용한 룩이 없습니다.")
        return
    refs = look.get("refs") or []
    if send is None:
        print(f"룩: {look.get('name')}\n\n## 영문 고정 문장(프롬프트 끝에 그대로)\n{look.get('en') or '(없음 — 한국어를 옮겨 쓸 것)'}")
        print(f"\n## 한국어 설명\n{look.get('desc') or '(없음)'}\n피할 것: {look.get('avoid') or '(없음)'}\n\n## 참고 이미지 {len(refs)}장")
    for i, r in enumerate(refs, 1):
        if send is not None and i not in send:
            continue
        path = fetch_img(get("epicrew_media." + r["mid"]) or "", f"look-{look['id']}-{i}.jpg")
        if send is None or not os.path.isfile(path):
            print(f"{i}. {path}")
        else:
            print(f"{i}. {upload_signed(mood_plate(path, crop))}")
    if send is not None:
        print("\n프롬프트 맨 끝에(N = 모델에 넣은 순서):\n" + LOOK_REF_LINE.format(n="N"))


def fetch_asset(t, i, f):
    """어셋 파일을 첨부한 할 일(note, target "files")의 파일 하나를 받아 /tmp/epicrew-shots/ 에 저장하고 경로를 돌려준다.
    파일 내용은 할 일에 들어 있지 않고, 클라우드 키 epicrew_media.<mid> 값(epicrew-img: 참조 또는 data:…)에 있다."""
    mid = str(f.get("mid") or "")
    v = get("epicrew_media." + mid) or ""
    safe = "".join(c if (c.isalnum() or c in "._-") else "_" for c in str(f.get("name") or "file"))[-80:]
    name = f"{t['id']}-file-{i + 1}-{safe}"
    if v.startswith("data:") and not v.startswith("data:image/"):
        import base64
        os.makedirs(SHOT_DIR, exist_ok=True)
        out = os.path.join(SHOT_DIR, name)
        with open(out, "wb") as fh:
            fh.write(base64.b64decode(v.split(",", 1)[1]))
        return out
    if not v:
        return "(파일을 아직 클라우드에서 찾을 수 없음 — 사용자의 앱이 동기화를 마치면 다시 시도)"
    return fetch_img(v, name)


def print_task(t):
    print(f"# {t.get('title')}  (id {t['id']}, 종류 {t.get('kind')}, 상태 {t.get('status')})")
    if (t.get("memo") or "").strip() and t.get("kind") != "note":
        print("\n## 사용자 추가 요청(memo) — 지침보다 우선\n" + t["memo"].strip())
    print("\n## 지침(guide)\n" + (t.get("guide") or ""))
    if t.get("target") == "shot":
        sz = t.get("shotSize") or {}
        print(f"\n## 캡처 그림 — 먼저 Read 도구로 열어 볼 것 ({sz.get('w', '?')}×{sz.get('h', '?')})\n" + fetch_shot(t))
    files = t.get("files") or []
    if t.get("target") == "files" and files:
        paths = [fetch_asset(t, i, f) + f"  ({f.get('name')}, {f.get('type') or '?'}, {f.get('size') or '?'} bytes)" for i, f in enumerate(files)]
        print(f"\n## 어셋 파일 {len(files)}개 — 먼저 열어 볼 것(그림은 Read 도구로)\n" + "\n".join(paths))
    refs = t.get("lookRefs") or []
    if refs:
        paths = [fetch_img(v, f"{t['id']}-look-{i + 1}.jpg") for i, v in enumerate(refs)]
        print(f"\n## 룩 가이드 참고 이미지 {len(refs)}장 — 먼저 Read 도구로 열어 볼 것(색감·조명·렌즈 느낌·질감·인물 표현 방식만 참고, 화면비·해상도는 참고하지 않음)\n" + "\n".join(paths))
    if t.get("kind") in ("frames", "note") and t.get("projectId"):
        print(f"\n## 그림 모델로 컷 그림을 만들면\n룩 참고 이미지도 함께 넣을 것: tools/epicrew_cloud.py look {t['projectId']} (이어서 --send 로 고른 그림 올리기)")
    rimgs = t.get("refImgs") or []
    if rimgs:
        paths = [fetch_img(v, f"{t['id']}-ref-{i + 1}.jpg") for i, v in enumerate(rimgs)]
        print(f"\n## 참고 그림 {len(rimgs)}장(지금 대표 그림) — 먼저 Read 도구로 열어 볼 것\n" + "\n".join(paths))
    guides = t.get("guides") or []
    if guides:
        paths = [fetch_asset(t, i, f) + f"  ({f.get('name')})" for i, f in enumerate(guides)]
        print(f"\n## 3D 가이드 영상 {len(guides)}개 — 몇 장면을 그림으로 뽑아 먼저 보고, 영상 모델에 참고 영상으로 넣을 것\n" + "\n".join(paths))
    locks = t.get("locks") or []
    if locks:
        ok = [str(n) for n in (t.get("lockOk") or [])]
        lines = [f"- {x.get('scene')} {x.get('label')} (sceneId {x.get('sceneId')}, 컷 {x.get('cut')}) {x.get('description') or ''}" +
                 ("  ← 앱에서 사용자가 이미 확인함" if (t.get("lockOkAll") or str(x.get("cut")) in ok) and x.get("sceneId") == t.get("sceneId") else "") for x in locks]
        print("\n## 잠긴 컷 — 바꾸는 결과를 내기 전에 대화에서 사용자에게 '잠긴 컷인데 고칠까요?' 한 번 더 확인할 것\n"
              "허락받으면 그 컷 결과 항목에 \"confirmed\": true. 확인 안 된 잠긴 컷 결과는 앱이 넣지 않고 건너뜀.\n" + "\n".join(lines))
    print("\n## 입력(prompt)\n" + (t.get("prompt") or ""))
    print("\n## 결과 형식(output)\n" + (t.get("output") or ""))
    print("\n## 크레딧\nHiggsfield로 그림·영상·소리를 만들었으면 task-done에 --credits <file> 로 쓴 크레딧을 함께 적을 것(형식은 도구 설명의 ★ 크레딧).")
    if t.get("kind") == "note" and "cuts" not in (t.get("guide") or ""):
        print("\n## 컷 반영(옛 앱에서 담긴 요청에도 적용)\n" + NOTE_CUTS_HINT)
    if t.get("kind") == "note" and "그림도 바꿀지" not in (t.get("guide") or ""):
        print("\n## 그림도 바꿀지 묻기(옛 앱에서 담긴 요청에도 적용)\n" + NOTE_IMG_HINT)


def load_credits(path, t=None):
    """크레딧 기록 파일을 읽어 확인한다. t(할 일)가 있으면 그 장면을 기본값으로 넣는다."""
    arr = json.load(open(path, encoding="utf-8"))
    if not isinstance(arr, list) or not arr:
        sys.exit('크레딧 기록은 [{"id": "job id", "n": 1, "kind": "image"}, ...] 배열이어야 합니다.')
    out = []
    for i, x in enumerate(arr):
        n = x.get("n") if isinstance(x, dict) else None
        if isinstance(n, bool) or not isinstance(n, (int, float)) or n < 0 or not str(x.get("id") or "").strip() or x.get("kind") not in CREDIT_KINDS:
            sys.exit(f"크레딧 {i + 1}번째 항목에는 id, n(0 이상 숫자), kind({'/'.join(CREDIT_KINDS)})가 있어야 합니다.")
        r = {"id": str(x["id"]).strip(), "n": n, "kind": x["kind"], "ts": x.get("ts") or int(time.time() * 1000)}
        for k in ("docId", "sceneId"):
            v = x[k] if k in x else (t or {}).get(k)
            if v:
                r[k] = v
        if x.get("approx"):
            r["approx"] = True
        out.append(r)
    return out


def save_credits(pid, rows, batch=None):
    """한 번 적을 때마다 새 키에 넣는다. 여러 대화가 동시에 적어도 서로 덮어쓰지 않는다."""
    if not any(it.get("id") == pid for it in (json.loads(get(PIDX_KEY) or "null") or {"items": []})["items"]):
        sys.exit(f"작품 {pid} 를 찾을 수 없어 크레딧을 적지 않았습니다.")
    put(f"{CREDIT_PREFIX}{pid}.{batch or new_id()}", json.dumps(rows, ensure_ascii=False))
    print(f"크레딧 {sum(x['n'] for x in rows):g}을(를) 적었습니다({len(rows)}건).")


def show_credits(pid):
    rows = {}
    for r in http("GET", f"/rest/v1/{TABLE}?select=value&key=like.{urllib.parse.quote(CREDIT_PREFIX + pid, safe='')}.*") or []:
        rows.update({x["id"]: x for x in json.loads(r["value"])})
    print(f"합계 {sum(x['n'] for x in rows.values()):g} ({len(rows)}건)")
    for k in CREDIT_KINDS:
        print(f"  {k}: {sum(x['n'] for x in rows.values() if x['kind'] == k):g}")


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
    elif cmd == "tasks":
        ts = list_tasks()
        show = ts if "--all" in a else [t for t in ts if t.get("status") == "pending"]
        if not show:
            print("대기 중인 할 일이 없습니다." if "--all" not in a else "할 일이 없습니다.")
        if "--full" in a:
            for i, t in enumerate(show):
                print(("\n" + "=" * 60 + "\n") if i else "", end="")
                print(f"[{i + 1}/{len(show)}]", end=" ")
                print_task(t)
            return
        for t in show:
            made = datetime.fromtimestamp(t.get("createdAt", 0) / 1000, timezone.utc).astimezone().strftime("%m-%d %H:%M")
            print(f"{t['id']} | {t.get('status')} | {t.get('kind')} | {t.get('title', '')} | {made}")
    elif cmd == "task":
        print_task(load_task(a[1]))
    elif cmd == "task-done":
        t = load_task(a[1])
        if t.get("status") != "pending":
            sys.exit(f"이 할 일은 '{t.get('status')}' 상태입니다(대기 중인 것만 처리). draft면 사용자가 아직 전달하지 않은 것입니다.")
        res = json.load(open(a[2], encoding="utf-8"))
        n = check_result(t, res)
        credits = load_credits(a[a.index("--credits") + 1], t) if "--credits" in a else None
        upload_vids(res)
        t.update({"status": "done", "result": res, "doneAt": int(time.time() * 1000), "error": None})
        put(TASK_PREFIX + t["id"], json.dumps(t, ensure_ascii=False))
        print(f"완료 표시했습니다: {t.get('title')}" + (f" ({n}개)" if n else "") + " — 앱이 열려 있으면 곧 자동으로 들어갑니다.")
        if credits:
            save_credits(t["projectId"], credits, t["id"])
    elif cmd == "credit-add":
        save_credits(a[1], load_credits(a[2]))
    elif cmd == "look":
        def opt(name, kind):
            return [kind(v) for v in a[a.index(name) + 1].split(",")] if name in a else None
        crop = opt("--crop", float)
        if crop and (len(crop) != 4 or not (0 <= crop[0] < crop[2] <= 1 and 0 <= crop[1] < crop[3] <= 1)):
            sys.exit("--crop 은 왼쪽,위,오른쪽,아래 를 0~1 사이로 적습니다. 예) 0.1,0,0.9,0.75")
        show_look(a[1], opt("--send", int), crop)
    elif cmd == "credits":
        show_credits(a[1])
    elif cmd == "task-fail":
        t = load_task(a[1])
        t.update({"status": "failed", "error": " ".join(a[2:]) or "처리하지 못했습니다.", "doneAt": int(time.time() * 1000)})
        put(TASK_PREFIX + t["id"], json.dumps(t, ensure_ascii=False))
        print("실패로 표시했습니다.")
    elif cmd == "get":
        print(get(a[1]))
    elif cmd == "put":
        put(a[1], open(a[2], encoding="utf-8").read())
        print("저장했습니다:", a[1])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
