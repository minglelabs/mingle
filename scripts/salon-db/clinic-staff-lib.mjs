// 병원 실장 계정 판별: 직함 찾기, 병원 문맥 확인, 소속 병원 매칭
import { pool } from './db.mjs';

// 구체적인 직함부터
const ROLES = [
  ['상담실장', /상담\s*실장/], ['총괄실장', /총괄\s*(상담\s*)?실장/], ['대표실장', /대표\s*실장/], ['수술실장', /수술\s*실장/],
  ['마케팅실장', /마케팅\s*실장/], ['실장', /실장|실땅|室長|室长|\bsil+ ?jang\b|\bshil+ ?jang\b/i],
  ['상담사', /상담사|상담\s*(담당|매니저)|consultant|counsell?or|咨询师|カウンセラー|tư vấn/i],
  ['코디네이터', /코디네이터|상담\s*코디|병원\s*코디|co-?ordinator|コーディネーター|协调/i],
  ['매니저', /매니저|manager|マネージャー/i], ['이사', /(총괄|대표|병원|상담|외과|의원|클리닉)\s*이사|이사\s*(입니다|\|)/],
  ['팀장', /팀장/], ['부장', /(원무|상담|총괄)\s*부장/],
];
export const roleOf = (t) => ROLES.find(([, re]) => re.test(t || ''))?.[0] ?? null;

const PLASTIC = /성형|쌍수|눈매|코수술|윤곽|양악|가슴\s*수술|지방흡입|지방이식|거상|plastic|整形|整容|美容外科|phẫu thuật/i;
const DERM = /피부과|피부\s*시술|레이저|울쎄라|써마지|보톡스|필러|리쥬란|스킨부스터|derma|皮膚科|皮肤科|da liễu/i;
const CLINIC = /의원|클리닉|병원|메디컬|시술|리프팅|미용의료|clinic|hospital|クリニック|医院|诊所/i;
// 병원 말고 다른 업종의 실장
const OTHER = /헤어|미용실|네일|속눈썹|왁싱|반영구|타투|치과|한의원|한방|동물|필라테스|헬스|분양|부동산|인테리어|웨딩|스튜디오|학원|자동차|보험|주류|주점|클럽|나이트|유흥|호빠|노래방/;
// 이름에 직함이 있거나, 병원 말이 들어 있으면 프로필을 열어 볼 가치가 있음
export function worthVisiting({ username = '', full_name }) {
  const name = full_name || '';
  if (OTHER.test(name) && !/성형외과|피부과/.test(name)) return false;
  if (/실장|실땅|室長|室长/.test(name) || /s(h)?il+jang/i.test(username)) return true;
  // 매니저·팀장·상담사 등은 다른 업종에도 많아서 이름에 병원 말이 같이 있을 때만
  if (roleOf(name)) return PLASTIC.test(name) || DERM.test(name) || CLINIC.test(name);
  return /성형외과|피부과/.test(name) && /[ |·_/\-]/.test(name.trim());
}
export function clinicKind(t) {
  const p = PLASTIC.test(t);
  const d = DERM.test(t);
  if (/성형외과/.test(t) && !/피부과/.test(t)) return 'plastic';
  if (/피부과/.test(t) && !/성형외과/.test(t)) return 'derm';
  return p && !d ? 'plastic' : d && !p ? 'derm' : null;
}
export const inClinic = (t) =>
  /성형외과|피부과/.test(t) || ((PLASTIC.test(t) || DERM.test(t) || CLINIC.test(t)) && !OTHER.test(t));

export async function addStaffCandidates(users, foundBy, hintSalonId = null) {
  let n = 0;
  for (const u of new Map(users.map((x) => [x.username.toLowerCase(), x])).values()) {
    if (!worthVisiting(u)) continue;
    // 병원 공식 계정은 제외
    const r = await pool.query(
      `INSERT INTO clinic_staff (handle, name, found_by, hint_salon_id)
       SELECT $1, $2, ARRAY[$3::text], $4::int
       WHERE NOT EXISTS (SELECT 1 FROM salons WHERE lower(instagram_handle) = lower($1))
       ON CONFLICT (handle) DO UPDATE SET
         found_by = CASE WHEN $3 = ANY(clinic_staff.found_by) THEN clinic_staff.found_by ELSE clinic_staff.found_by || $3::text END,
         hint_salon_id = coalesce(clinic_staff.hint_salon_id, EXCLUDED.hint_salon_id)
       RETURNING (xmax = 0) AS inserted`,
      [u.username, u.full_name?.replace(/\u0000/g, '') ?? null, foundBy, hintSalonId],
    );
    if (r.rows[0]?.inserted) n++;
  }
  return n;
}

const squash = (s) => (s || '').normalize('NFKC').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
// "유앤아이의원 명동점" → 브랜드 "유앤아이", 지점 "명동"
export function clinicParts(name) {
  const branch = name.match(/\s(\S+?)점?$/)?.[1] ?? null;
  const base = name.replace(/\(.*?\)/g, ' ').trim().split(/\s+/)[0];
  const core = squash(base).replace(/(성형외과|피부과|클리닉|의원|병원|메디컬)+$/g, '').replace(/(성형외과|피부과|클리닉|의원|병원)$/g, '');
  return { core, branch: /\s/.test(name.trim()) ? squash(branch).replace(/점$/, '') : null };
}

// 소속 병원 찾기: 소개글에 태그된 병원 계정 → 병원명 + (의원|성형외과|피부과|클리닉)
export function matchClinic(clinics, { text, mentions, hintSalonId }) {
  const byHandle = clinics.filter((c) => c.handle && mentions.includes(c.handle.toLowerCase()));
  const t = squash(text);
  const narrow = (list, basis) => {
    if (!list.length) return null;
    if (list.length === 1) return { salon_id: list[0].id, options: null, basis };
    const pick = list.filter((c) => (c.branch && c.branch.length >= 2 && t.includes(c.branch)));
    const near = pick.length ? pick : list.filter((c) => c.district && t.includes(squash(c.district).replace(/구$/, '')));
    if (near.length === 1) return { salon_id: near[0].id, options: null, basis };
    const hinted = list.find((c) => c.id === hintSalonId);
    if (hinted) return { salon_id: hinted.id, options: null, basis };
    return { salon_id: null, options: list.map((c) => c.id).slice(0, 40), basis: `${basis}(지점 여러 곳)` };
  };
  if (byHandle.length) return narrow(byHandle, '소개글 태그');
  // 병원명 + 업종 말. 한 글자 이름("별성형외과")은 앞이 끊긴 자리에서만 인정
  const SUFFIX = ['성형외과', '피부과', '클리닉', '의원', '병원'];
  const raw = (text || '').normalize('NFKC').toLowerCase();
  const found = clinics.flatMap((c) => {
    if (!c.core) return [];
    const suf = SUFFIX.filter((x) => c.core.length >= 2 ? t.includes(c.core + x)
      : /^[가-힣]$/.test(c.core) && new RegExp(`(^|[^0-9a-z가-힣])${c.core}\\s?${x}`).test(raw));
    return suf.length ? [{ c, same: suf.some((x) => squash(c.name).includes(x)) }] : [];
  });
  // "더예쁨성형외과" 안의 "예쁨"처럼 짧은 이름이 걸리는 것 방지: 가장 긴 브랜드만
  const longest = Math.max(0, ...found.map((f) => f.c.core.length));
  const top = found.filter((f) => f.c.core.length === longest);
  const same = top.filter((f) => f.same).map((f) => f.c);
  // 업종 말까지 같은 곳 우선. 다르면("러브미 성형외과" ↔ "러브미의원") 확정하지 않고 후보로만
  const hit = same.length ? narrow(same, '병원명')
    : top.length ? { salon_id: null, options: top.map((f) => f.c.id).slice(0, 40), basis: '비슷한 병원명' } : null;
  if (hit) return hit;
  return hintSalonId ? { salon_id: hintSalonId, options: null, basis: '병원 게시물 태그' } : null;
}

export async function loadClinics() {
  const { rows } = await pool.query(
    `SELECT id, name, kind, district, instagram_handle AS handle, naver_visitor_reviews AS reviews FROM salons WHERE kind <> 'hair'`);
  return rows.map((r) => ({ ...r, ...clinicParts(r.name) }));
}
