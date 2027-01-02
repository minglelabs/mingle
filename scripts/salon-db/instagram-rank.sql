-- 인스타 운영 활발도 + 정보량 랭킹 (instagram_rank 뷰)
-- 기준 시각: 업체별 인스타 수집 시각(enriched_at.instagram). 게시물 12개는 수집 당시 최신 피드.
-- 점수는 업종(kind) 안에서의 백분위로 계산해서, 미용실·성형외과·피부과를 같은 잣대로 섞어 뽑을 수 있게 함.
--
--   활동 45%: 마지막 게시물 경과일, 90일 내 게시물 수, 24시간 내 스토리
--   정보량 40%: 전체 게시물 수, 팔로워, 릴스 수, 게시물 형식 다양성, 하이라이트 수, 소개글·링크·연락처
--   반응 + 오프라인 평판 15%: 게시물당 댓글, 네이버 방문자·블로그 리뷰, 네이버 예약
--
-- 사용: psql salon_db -f instagram-rank.sql && psql salon_db -c "select * from instagram_picks"

DROP VIEW IF EXISTS instagram_top100;
DROP VIEW IF EXISTS instagram_picks;
DROP VIEW IF EXISTS instagram_rank;
CREATE VIEW instagram_rank AS
WITH shared AS (
  SELECT instagram_handle, count(*) AS n FROM salons
  WHERE raw_instagram ? 'user' GROUP BY 1
),
base AS (
  SELECT s.id, s.kind, s.city, s.district, s.name, s.phone, s.instagram_handle AS handle,
         s.naver_url, s.kakao_url, s.website,
         (s.enriched_at->>'instagram')::timestamptz AS fetched,
         s.raw_instagram->'user' AS u,
         s.raw_instagram->'posts' AS posts,
         s.raw_instagram->>'header' AS header,
         coalesce(s.raw_instagram->>'email', '') <> '' OR coalesce(s.raw_instagram->>'phone', '') <> '' AS ig_contact,
         coalesce(s.naver_visitor_reviews, 0) AS naver_visitor,
         coalesce(s.naver_blog_reviews, 0) AS naver_blog,
         coalesce(s.naver_booking, false) AS naver_booking,
         sh.n AS handle_shared
  FROM salons s JOIN shared sh USING (instagram_handle)
  WHERE s.raw_instagram ? 'user'
    AND NOT s.raw_instagram ? 'goneAt'
    AND s.status ~ '영업|정상'
    AND s.instagram_handle ~ '^[A-Za-z0-9._]+$'
    AND s.instagram_handle <> 'https'
    AND NOT coalesce((s.raw_instagram->'user'->>'is_private')::boolean, false)
),
feat AS (
  SELECT b.*, ps.n_posts, ps.last_post, ps.posts_90d, ps.posts_30d, ps.n_types, ps.n_video,
         ps.avg_comments, ps.avg_caption,
         (b.u->>'follower_count')::int AS followers,
         (b.u->>'media_count')::int AS media,
         coalesce((b.u->>'total_clips_count')::int, 0) AS reels,
         b.u->>'full_name' AS ig_name,
         b.u->>'category' AS ig_category,
         b.u->>'biography' AS bio,
         b.u->>'external_url' AS ig_link,
         extract(epoch FROM b.fetched - ps.last_post) / 86400 AS days_since_post,
         coalesce((b.u->>'latest_reel_media')::bigint, 0) > extract(epoch FROM b.fetched) - 86400 AS story_24h,
         (SELECT count(*) FROM regexp_split_to_table(split_part(b.header, '메시지 보내기', 2), E'\n') l
           WHERE btrim(l) NOT IN ('', '하이라이트', '연락처', '이메일', '길찾기', '전화하기', '예약하기')) AS highlights
  FROM base b
  CROSS JOIN LATERAL (
    -- 행마다 게시물 12개를 바로 집계 (GROUP BY 후 조인하면 플래너가 중첩 루프로 폭주함)
    SELECT count(*) AS n_posts,
           max((p->>'taken_at')::timestamptz) AS last_post,
           count(*) FILTER (WHERE (p->>'taken_at')::timestamptz > b.fetched - interval '90 days') AS posts_90d,
           count(*) FILTER (WHERE (p->>'taken_at')::timestamptz > b.fetched - interval '30 days') AS posts_30d,
           count(DISTINCT p->>'type') AS n_types,
           count(*) FILTER (WHERE p->>'type' = '2') AS n_video,
           avg(coalesce((p->>'comments')::int, 0)) AS avg_comments,
           avg(length(coalesce(p->>'caption', ''))) AS avg_caption
    FROM jsonb_array_elements(b.posts) p
  ) ps
),
eligible AS (
  -- "관리가 살아 있는" 최소 조건
  SELECT * FROM feat
  WHERE days_since_post <= 30
    AND posts_90d >= 4
    AND media >= 50
    AND followers >= 300
    AND handle_shared <= 2        -- 여러 지점이 공유하는 체인 본사 계정은 제외
),
pct AS (
  SELECT e.*,
         percent_rank() OVER (PARTITION BY kind ORDER BY media) AS p_media,
         percent_rank() OVER (PARTITION BY kind ORDER BY followers) AS p_followers,
         percent_rank() OVER (PARTITION BY kind ORDER BY highlights) AS p_highlights,
         percent_rank() OVER (PARTITION BY kind ORDER BY avg_comments) AS p_comments,
         percent_rank() OVER (PARTITION BY kind ORDER BY naver_visitor + naver_blog) AS p_naver
  FROM eligible e
),
scored AS (
  SELECT
    round((
      -- 활동 45
        15 * CASE WHEN days_since_post <= 3 THEN 1 WHEN days_since_post <= 7 THEN 0.85
                  WHEN days_since_post <= 14 THEN 0.6 ELSE 0.3 END
      + 22 * least(posts_90d, 12) / 12.0
      +  8 * story_24h::int
      -- 정보량 40 (total_clips_count는 거의 모두 1이라 안 씀 → 최근 12개 중 영상 비중으로 대신)
      + 10 * p_media
      +  9 * p_followers
      +  4 * least(n_video, 6) / 6.0
      +  6 * (n_types - 1) / 2.0
      +  5 * p_highlights
      +  2 * (length(coalesce(bio, '')) >= 40)::int
      +  2 * (coalesce(ig_link, '') <> '')::int
      +  2 * ig_contact::int
      -- 반응 + 오프라인 15
      +  5 * p_comments
      +  7 * p_naver
      +  3 * naver_booking::int
    )::numeric, 1) AS score,
    pct.*
  FROM pct
)
-- 같은 인스타 계정이 두 업체에 걸려 있으면 점수 높은 쪽 하나만
SELECT DISTINCT ON (handle)
  score, kind, city, district, name,
  split_part(name, ' ', 1) AS brand,
  -- 개인(원장·의사·디자이너) 계정인지 대략 구분: 이름의 직함, 핸들의 dr./doctor, 영문 이름 두 단어만 있는 경우.
  -- 소개글은 매장 계정도 '대표원장', '의사' 등을 적는 일이 많아서 보지 않음.
  CASE WHEN ig_name ~* '원장|대표|실장|디자이너|팀장|디렉터|선생|쌤|닥터|director|designer|stylist'
         OR handle ~* '^dr\.|doctor'
         OR (ig_name ~ '^[A-Z][A-Za-z]+ [A-Z][A-Za-z]+$'
             AND ig_name !~* 'clinic|hair|salon|studio|beauty|skin|surgery|shop|lab|house|official')
       THEN '원장·디자이너' ELSE '매장' END AS account_type,
  handle, ig_name, ig_category, bio,
  followers, media, highlights, posts_30d, posts_90d,
  round(days_since_post::numeric, 1) AS days_since_post, last_post::date AS last_post, story_24h,
  n_types, n_video, round(avg_comments::numeric, 1) AS avg_comments,
  naver_visitor, naver_blog, naver_booking, phone, ig_link, naver_url, kakao_url, website,
  fetched::date AS ig_fetched, id
FROM scored
ORDER BY handle, score DESC;

-- 연락 후보 선정: 미용실 200곳, 성형외과·피부과 합쳐서 100곳.
-- 그룹 안에서 점수순. 같은 브랜드(업체명 첫 단어)는 업종마다 최대 3곳까지.
-- 성형외과·피부과는 점수 백분위를 업종 안에서 매겨서 섞어 줄 세워도 한쪽으로 쏠리지 않음.
DROP VIEW IF EXISTS instagram_picks;
CREATE VIEW instagram_picks AS
WITH seats(grp, n) AS (VALUES ('미용실', 200), ('성형·피부과', 100)),
capped AS (
  SELECT r.*,
         CASE WHEN kind = 'hair' THEN '미용실' ELSE '성형·피부과' END AS grp,
         row_number() OVER (PARTITION BY kind, brand ORDER BY score DESC, id) AS brand_rank
  FROM instagram_rank r
),
ranked AS (
  SELECT c.*, row_number() OVER (PARTITION BY grp ORDER BY score DESC, id) AS rank
  FROM capped c WHERE brand_rank <= 3
)
SELECT r.* FROM ranked r JOIN seats s USING (grp)
WHERE r.rank <= s.n
ORDER BY r.grp = '미용실' DESC, r.rank;
