#!/bin/bash
# instagram_picks 뷰(미용실 200 + 성형·피부과 100)를 엑셀용 CSV(UTF-8 BOM)로 내보냄
set -e
cd "$(dirname "$0")"
psql salon_db -q -f instagram-rank.sql 2>&1 | grep -v NOTICE || true
OUT="${1:-$HOME/salon-db/export/picks-instagram.csv}"
mkdir -p "$(dirname "$OUT")"
TMP="$OUT.tmp"
psql salon_db -c "\copy (select grp as \"그룹\", rank as \"그룹 내 순위\", score as \"점수\",
  case kind when 'hair' then '미용실' when 'derm' then '피부과' else '성형외과' end as \"업종\",
  city as \"시\", district as \"구\", name as \"업체명\", account_type as \"계정유형\",
  '@'||handle as \"인스타\", 'https://www.instagram.com/'||handle||'/' as \"인스타링크\", ig_name as \"인스타이름\",
  followers as \"팔로워\", media as \"게시물수\", posts_30d as \"최근30일게시\", posts_90d as \"최근90일게시(최대12)\",
  last_post as \"마지막게시일\", case when story_24h then 'O' else '' end as \"스토리24h\",
  highlights as \"하이라이트수\", avg_comments as \"평균댓글\",
  naver_visitor as \"네이버방문자리뷰\", naver_blog as \"네이버블로그리뷰\",
  case when naver_booking then 'O' else '' end as \"네이버예약\",
  phone as \"전화\", ig_link as \"바이오링크\", naver_url as \"네이버\", kakao_url as \"카카오\", website as \"홈페이지\",
  ig_fetched as \"인스타수집일\", id
  from instagram_picks) to '$TMP' with csv header"
{ printf '\xEF\xBB\xBF'; cat "$TMP"; } > "$OUT" && rm "$TMP"
echo "$OUT"
