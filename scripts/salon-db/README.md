# salon-db — 서울/부산 미용실 아웃리치 DB

로컬 Postgres `salon_db`에 서울·부산 미용실을 모으고, 연락 돌릴 순위를 매기는 스크립트.
모두 각 서비스의 **공식 API**만 쓴다 (지도/인스타 화면 자동 크롤링 없음).

| 단계 | 소스 | 얻는 것 | 필요한 키 |
|---|---|---|---|
| 1 `import:public` | 행정안전부 생활_미용업 (data.go.kr 15154918) | 인허가 받은 전 업소, 영업/폐업, 주소 | `DATA_GO_KR_KEY` |
| 2 `enrich:kakao` | 카카오 로컬 API | 전화, 좌표, 카카오맵 링크 | `KAKAO_REST_KEY` |
| 3 `enrich:naver` | 네이버 검색 API(지역) | 홈페이지 링크 → 인스타 핸들 | `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` |
| 4 `enrich:google` | Google Places API (New) | 평점, 리뷰 수, 매장 사진, 웹사이트 | `GOOGLE_MAPS_KEY` (유료, `LIMIT`/`GOOGLE_WHERE`로 대상 축소) |
| 5 `enrich:instagram` | Instagram Graph API Business Discovery | 팔로워, 게시물 수, 최근 사진 12장 | `IG_USER_ID`, `IG_ACCESS_TOKEN` |
| 6 `rank` | — | `score` 계산 + `outreach` 뷰 | — |
| 7 `rank:instagram` | — | 인스타 운영 활발도·정보량 점수 `instagram_rank` 뷰, 연락 후보 `instagram_picks` 뷰(미용실 200 + 성형·피부과 100), CSV | — |

```bash
cd scripts/salon-db && pnpm install
createdb salon_db && pnpm migrate
DATA_GO_KR_KEY=... pnpm import:public
KAKAO_REST_KEY=... pnpm enrich:kakao
NAVER_CLIENT_ID=... NAVER_CLIENT_SECRET=... pnpm enrich:naver
GOOGLE_MAPS_KEY=... LIMIT=500 GOOGLE_WHERE="district IN ('강남구','마포구')" pnpm enrich:google
IG_USER_ID=... IG_ACCESS_TOKEN=... pnpm enrich:instagram
pnpm rank
psql salon_db -c "select * from outreach limit 50"
```

- 모든 enrich는 `enriched_at`에 소스별 시각을 남겨서 다시 돌리면 남은 곳만 처리한다.
- 영업 중(`status ~ '영업|정상'`)인 곳만 enrich 한다.
- 연락 기록은 `contact_status`(todo/contacted/replied/partner/declined), `contact_notes`에.
- 사진: `salon_photos`. Google 사진은 photo name만 저장 →
  `https://places.googleapis.com/v1/{url}/media?maxWidthPx=800&key=KEY` 로 보기, 작성자 표기(`attribution`) 필수.
  인스타 사진 URL은 만료되니 필요할 때 `enrich:instagram` 재실행.
- Fresha: 공개 API 없음. 한국 매장 수가 적어 수동으로 `fresha_url`에 기입.

## 인스타 기반 연락 후보: 미용실 200 + 성형·피부과 100 (`instagram-rank.sql`)

`./export-picks.sh` → 뷰를 다시 만들고 `~/salon-db/export/picks-instagram.csv`(엑셀용 UTF-8 BOM)로 내보낸다.
`uv run --with openpyxl python export-picks-xlsx.py` → 링크·서식 있는 `~/salon-db/export/picks-instagram.xlsx`, 그룹별 시트 두 개 (공유 시트로 가져올 때 이 파일 사용).
`pnpm review` → http://127.0.0.1:4788 에서 선정 목록을 그룹별 카드로 확인 (프로필·지표·최근 게시물 12장, 썸네일은 `~/salon-db/thumbs`에 캐시).

- 기준 시각은 업체별 인스타 수집 시각. 최근 게시물 12개와 프로필로 계산.
- 후보 조건: 비공개 아님, 마지막 게시 30일 이내, 최근 90일 게시 4개 이상, 전체 게시물 50개 이상, 팔로워 300 이상,
  3곳 이상이 같이 쓰는 체인 본사 계정 제외.
- 점수(100점): 활동 45(마지막 게시 경과일, 90일 게시 수, 24시간 스토리) + 정보량 40(게시물 수·팔로워 백분위,
  영상 비중, 게시물 형식 다양성, 하이라이트 수, 소개글·바이오 링크·연락처) + 반응·평판 15(평균 댓글, 네이버 리뷰, 네이버 예약).
  백분위는 업종 안에서 계산.
- 선정: 같은 계정은 한 번만, 한 브랜드 최대 3곳. 미용실은 점수순 200곳, 성형외과·피부과는 합쳐서 점수순 100곳
  (백분위를 업종 안에서 매기므로 섞어도 한쪽으로 쏠리지 않음). 자리 수는 `instagram_picks`의 `seats`에서 바꾼다.
- `account_type`: 이름·핸들·소개글로 원장·의사·디자이너 개인 계정인지 대략 구분한 값(확인용).
- 좋아요 수는 대부분 숨김(3으로 찍힘)이라 쓰지 않음. `total_clips_count`도 거의 1이라 안 씀.

## 카카오맵 브라우저 수집 (현재 주력)

API 키 없이 크롬(로그인된 프로필)에서 카카오맵을 직접 돌며 모은다. 네이버 지도는 Claude in Chrome 정책상 접근 불가.

1. `pnpm migrate` 후 `crawl_queries`에 `dong-queries.txt`(서울 426 + 부산 206 행정동 × "미용실") 적재
   `psql salon_db -c "\copy crawl_queries(query) FROM 'dong-queries.txt'"`
2. `node collector-server.mjs` (127.0.0.1:4777, 결과를 salon_db에 저장)
3. 크롬 탭 두 개에 스크립트 붙여넣기 (처음 한 번 "로컬 네트워크 접근" 허용 필요)
   - `map.kakao.com` 탭 → `browser/kakao-list.js`: 동별 검색, 목록 34페이지(최대 ~500곳)까지 넘기며 이름·주소·전화·평점·블로그 리뷰수
   - `place.map.kakao.com/<아무 id>` 탭 → `browser/kakao-details.js`: 블로그 리뷰 많은 순으로 상세 JSON → 인스타 링크, 전화, 사진 20장, 메뉴·가격, 태그
4. 진행 확인: `curl 127.0.0.1:4777/stats`
5. 멈추기: 탭 콘솔에서 `window.__salonListStop = true` / `window.__salonDetailStop = true`

카카오 목록의 "리뷰 N"은 블로그 리뷰 수 → `blog_review_count`. 카카오 자체 별점 리뷰는 `kakao_review_count`.

## 업데이트 다시 돌리기

`REFRESH_BEFORE=날짜`를 주면 그 전에 받은 곳을 다시 받는다. 끝난 곳은 건너뛰므로 멈췄다가 같은 명령으로 이어서 돌리면 된다. 로그는 `~/salon-db/logs/`.

```bash
REFRESH_BEFORE=2026-12-29 nohup caffeinate -i node instagram-cycle.mjs > ~/salon-db/logs/instagram.log 2>&1 &
REFRESH_BEFORE=2026-12-29 LIMIT=300 REST=20 nohup ./run-loop.sh naver-place.mjs > ~/salon-db/logs/naver.log 2>&1 &
REFRESH_BEFORE=2026-12-29 LIMIT=300 REST=20 nohup ./run-loop.sh clinic-websites.mjs > ~/salon-db/logs/website.log 2>&1 &
```

- 인스타: 순서는 선정된 곳(`refresh_first`) → 병원 → 미용실(최근 활동순). `salons.raw_instagram`은 최신 12개, `instagram_posts`는 지금까지 본 게시물 전부.
  계정이 사라지면 옛 데이터는 두고 `raw_instagram.goneAt`만 남긴다. 챌린지·로그인 화면이면 전부 멈춘다.
- 본인(또는 공동 작성) 게시물만 저장한다. 2026-11 수집분에는 홈 피드의 hashchat 게시물·광고가 약 850개 계정에 섞여 있었고, 4곳 이상에 겹친 것은 2026-12-29에 지웠다.
- 카카오맵은 2026-12부터 상세 페이지가 map.kakao.com으로 넘어가고 캡차 토큰 확인이 생겨 자동 수집을 멈췄다 (우회하지 않음).

## 성형외과·피부과 실장 계정 (`clinic_staff`)

인스타 계정 검색으로 상담실장·총괄실장·코디네이터 등을 찾는다. 보기: `psql salon_db -c "select * from clinic_staff_list"`

- `node clinic-staff.mjs seed` → 검색어(업종×직함, 지역, 시술, 성씨, 병원명별) → `search` → `visit`. `instagram-cycle.mjs`가 업체 업데이트와 번갈아 돌린다.
- 이름·소개글에 병원 직함을 스스로 공개한 계정만 `staff`. 직함이 없거나 비공개인 계정은 핸들만 남기고(재방문 방지) 프로필은 저장하지 않는다.
- 소속 병원은 소개글의 병원 계정 태그 → 병원명 순으로 매칭한다(`match_basis`). 한 곳으로 못 좁히면 `salon_id`는 비우고 `salon_options`에 후보를 둔다.
- 매칭 규칙을 고친 뒤에는 `node clinic-staff.mjs rematch`.

## 병원 (성형외과·피부과·미용의원)

같은 `salons` 테이블에 `kind`(`hair` | `plastic` | `derm`)로 구분해 넣는다. 미용의원은 카카오에서 대부분 피부과 카테고리라 `derm`.

1. `clinic-queries.txt`(행정동 × 성형외과/피부과)를 `crawl_queries`에 적재 (`kind` 지정)
2. `node kakao-pw.mjs list` / `node kakao-pw.mjs details` — 카카오 수집을 헤드리스 크롬에서 (내 크롬 탭 불필요)
3. `naver-place.mjs` — 병원은 `/hospital` 경로로 매칭, 병원 먼저 처리
4. `clinic-websites.mjs` — 병원 홈페이지에서 인스타·카카오톡 채널·이메일·전화·외국어 페이지 (robots.txt가 막은 사이트는 건너뜀)
5. 실행은 `./run-loop.sh <script>`로 (메모리 여유 확인 후 반복 실행)

강남언니(unni.app)와 성예사는 robots.txt가 자동 수집을 막고 있어(성예사는 Claude 계열 봇 명시 차단) 수집하지 않는다.
