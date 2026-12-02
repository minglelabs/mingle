/**
 * What an operator account's profile photo shows, picked by the server so
 * that 100 accounts end up with 100 visibly different photos: kind of photo,
 * how much of the person shows, appearance, build, outfit, pose, how it was
 * shot, and where. The image model only draws the picked spec.
 *
 * Pure data and pure functions (no server imports): the admin pages show the
 * Korean labels, and the picker is unit-tested with a seeded random.
 *
 * Fixed rules, whatever is picked: adults only, everyday or sports clothing
 * (never underwear, swimwear-only or a sexualized pose), no real person, no
 * existing character, no text or logo in the image.
 */
import { phonePhotoRealism } from './photo-realism'
import { MIRROR_FRAMINGS, MIRROR_PLACES } from './mirror-places'
import { describeFace, foreheadFringe, HAIRLINE, subtleTraits, type FaceGrade } from './face-anatomy'
export const AVATAR_SPEC_VERSION = 1

export type AvatarCategory = 'face' | 'partial' | 'back' | 'body' | 'part' | 'group' | 'object' | 'animal' | 'scenery' | 'other'

export type AvatarPersona = {
  /** 'female' | 'male' | null (unknown: the model follows the name). */
  gender: string | null
  name: string | null
  age: number | null
  /** ISO 3166-1 alpha-2 persona country. */
  country: string | null
  countryName: string | null
  city: string | null
  bio: string | null
}

export type AvatarSpec = {
  version: number
  category: AvatarCategory
  subtype: string
  /** Staff-facing summary, e.g. "뒷모습 · 바다를 바라봄". */
  labelKo: string
  /** Every picked option by axis, for staff and for avoiding repeats. */
  attributes: Record<string, string>
  prompt: string
}

type Random = () => number
/** [key, weight, prompt fragment]. */
type Option = readonly [key: string, weight: number, text: string]

function pick(options: readonly Option[], random: Random): Option {
  const total = options.reduce((sum, option) => sum + option[1], 0)
  let roll = random() * total
  for (const option of options) {
    roll -= option[1]
    if (roll < 0) return option
  }
  return options[options.length - 1]
}

// ─── 1. Kind of photo ────────────────────────────────────────────────────────

export const AVATAR_CATEGORIES: ReadonlyArray<{ key: AvatarCategory; ko: string; weight: number }> = [
  // Staff (2026-11-09): too few profile pictures showed a face; the face now leads.
  { key: 'face', ko: '얼굴 위주', weight: 72 },
  { key: 'partial', ko: '얼굴 일부·가림', weight: 14 },
  // Staff (2026-11-28): no profile photo without a face any more (back, body, part, object,
  // animal and scenery are 0; a photo without a face is for posts only).
  { key: 'back', ko: '뒷모습', weight: 0 },
  { key: 'body', ko: '몸 위주', weight: 0 },
  { key: 'part', ko: '손·발·부분', weight: 0 },
  { key: 'group', ko: '여러 명', weight: 6 },
  // Staff 2026-11-24: more scenery, solid-color and fan (a singer or actor they like) pictures, a little less anime.
  { key: 'object', ko: '사물', weight: 0 },
  { key: 'animal', ko: '동물', weight: 0 },
  { key: 'scenery', ko: '풍경·장소', weight: 0 },
  // Staff like 2D profile pictures (2026-11): about one in five accounts gets an anime-style drawing.
  // 2026-11-28: 40 → 20 so drawings stay about one in seven once the faceless photos left.
  { key: 'other', ko: '그림·글자', weight: 20 },
]

/** East Asian profiles hide the face more; Western and Latin American ones show it more. */
const FACE_SHY_COUNTRIES = new Set(['KR', 'JP', 'TW', 'CN'])
const FACE_FORWARD_COUNTRIES = new Set(['US', 'CA', 'GB', 'AU', 'FR', 'DE', 'ES', 'IT', 'BR', 'MX', 'AR', 'TR', 'RU'])

const CATEGORY_COUNTRY_FACTORS: Record<'shy' | 'forward', Partial<Record<AvatarCategory, number>>> = {
  shy: { face: 0.9, partial: 1.4, back: 1.3, object: 1.2, scenery: 1.2 },
  forward: { face: 1.3, body: 1.15, partial: 0.8, object: 0.8 },
}

/** Bio keywords (any language of the persona table) that pull the photo toward a subject. */
const BIO_HINTS: ReadonlyArray<{ pattern: RegExp; category: AvatarCategory; subtype?: string; factor: number }> = [
  { pattern: /cat|고양이|猫|ねこ|gato|chat\b|katze|kedi|mèo|แมว|kucing/i, category: 'animal', subtype: 'cat', factor: 8 },
  { pattern: /dog|강아지|犬|いぬ|perro|cachorro|chien|hund|köpek|chó|หมา|anjing/i, category: 'animal', subtype: 'dog', factor: 6 },
  { pattern: /gym|헬스|운동|筋トレ|ジム|fitness|academia|gimnasio|workout|健身/i, category: 'body', subtype: 'gym_mirror', factor: 3 },
  { pattern: /coffee|커피|카페|コーヒー|カフェ|café|kaffee|kahve|cà phê|咖啡/i, category: 'object', subtype: 'coffee', factor: 2.5 },
  { pattern: /travel|여행|旅行|viaj|voyage|reisen|seyahat|du lịch|เที่ยว/i, category: 'back', subtype: 'travel_landmark', factor: 2 },
  { pattern: /guitar|기타|ギター|music|음악|音楽|música|musique|müzik/i, category: 'object', subtype: 'instrument', factor: 2 },
  { pattern: /photo|사진|写真|カメラ|camera|foto/i, category: 'scenery', factor: 2 },
  { pattern: /book|책|독서|読書|libro|livre|buch|kitap/i, category: 'object', subtype: 'book', factor: 2 },
]

type Subtype = { key: string; ko: string; weight: number; text: string }

function sub(key: string, ko: string, weight: number, text: string): Subtype {
  return { key, ko, weight, text }
}

// ─── 2. Subtypes per kind ────────────────────────────────────────────────────

export const AVATAR_SUBTYPES: Record<AvatarCategory, readonly Subtype[]> = {
  face: [
    sub('front', '정면', 5, 'facing the camera straight on'),
    sub('front_gaze_off', '정면, 시선 비낌', 3, 'face toward the camera but eyes looking slightly off to the side'),
    sub('three_quarter', '45도 반측면', 5, 'face turned about 45 degrees from the camera'),
    sub('profile', '옆모습', 3, 'in full side profile, looking away'),
    sub('high_angle', '위에서 내려찍음', 3, 'shot from above with the arm stretched out, looking up at the phone'),
    sub('low_angle', '아래에서 올려찍음', 1.5, 'shot from slightly below chin level'),
    sub('head_down', '고개 숙임', 1.5, 'head tilted down, eyes lowered, caught mid-moment'),
    sub('look_back', '뒤돌아보는 순간', 2, 'glancing back over the shoulder toward the camera'),
    sub('laughing', '웃다가 찍힘', 2, 'caught laughing, eyes half closed, not posed'),
    sub('lying_down', '누워서 셀카', 1, 'lying on a bed or sofa, phone held above the face'),
    // Staff (2026-11-23): many real people use their ID or studio profile photo; almost none here did.
    sub('id_photo', '증명사진', 3.5, 'a head-and-shoulders ID photo'),
  ],
  // Staff (2026-11-28): the face must still be seen; shots where it is not are 0.
  partial: [
    sub('mirror_phone', '폰으로 가린 거울 셀카', 0, 'a mirror selfie where the phone covers most of the face'),
    sub('hand_cover', '손으로 가림', 3, 'one hand covering the mouth or one eye'),
    sub('mask', '마스크', 2.5, 'wearing a plain face mask, only the eyes visible'),
    sub('sunglasses', '선글라스', 2.5, 'wearing sunglasses that hide the eyes'),
    sub('cap_brim', '모자 챙', 2.5, 'a cap pulled low so the brim shadows the eyes'),
    sub('hair_cover', '머리카락으로 가림', 2, 'hair falling across half of the face'),
    sub('object_cover', '컵·꽃·책으로 가림', 2.5, 'holding a cup, a flower or a book in front of the lower face'),
    sub('cropped_half', '얼굴 절반 잘림', 0, 'framed so that only half of the face is inside the picture'),
    sub('below_eyes', '눈 아래만', 0, 'cropped so only the nose, lips and chin are in frame'),
    sub('backlit', '역광', 0, 'strongly backlit so the face is mostly in shadow'),
    sub('motion_blur', '흔들림', 0, 'slightly motion-blurred, the face soft and hard to make out'),
    sub('pet_cover', '반려동물로 가림', 1, 'holding a pet up so it covers part of the face'),
  ],
  back: [
    sub('sea_gaze', '바다를 바라봄', 3, 'seen from behind, standing and looking out at the sea'),
    sub('sunset_gaze', '노을을 바라봄', 1, 'seen from behind against a sunset sky'),
    sub('walking_street', '길 걷는 중', 3, 'seen from behind, walking down a street'),
    sub('stairs', '계단 오르는 중', 1.5, 'seen from behind, climbing outdoor stairs'),
    sub('window_gaze', '창밖을 봄', 2, 'seen from behind, looking out of a window'),
    sub('viewpoint', '전망대·다리 위', 2, 'seen from behind at a viewpoint or on a bridge, city or landscape beyond'),
    sub('travel_landmark', '여행지 앞', 2.5, 'seen from behind, standing in front of a well-known kind of travel sight'),
    sub('concert', '공연장', 1, 'seen from behind in a concert crowd, stage lights ahead'),
    sub('sitting_back', '앉은 뒷모습', 2, 'seen from behind, sitting on a bench, steps or the ground'),
    sub('arms_open', '팔 벌림', 1, 'seen from behind with both arms spread wide'),
    sub('tying_hair', '머리 묶는 중', 1, 'seen from behind, hands up tying the hair'),
    sub('head_shoulders', '머리·어깨만', 2, 'a close view of the back of the head and shoulders, the hairstyle the main subject'),
    sub('with_pet_walk', '반려동물과 산책', 1.5, 'seen from behind, walking a dog on a leash'),
    sub('bike', '자전거·오토바이', 1, 'seen from behind on a bicycle or scooter'),
    sub('far_small', '멀리서 작게', 2, 'a small figure seen from behind, far from the camera in a wide scene'),
  ],
  body: [
    sub('mirror_neck_down', '목 아래 거울 셀카', 4, 'a mirror selfie framed from the neck down, face out of frame'),
    sub('mirror_phone_up', '폰이 얼굴 위치인 거울 전신', 3, 'a full-length mirror selfie with the phone held exactly over the face'),
    sub('elevator_mirror', '엘리베이터 거울', 2, 'a full-body selfie in an elevator mirror, face cropped out at the top'),
    sub('fitting_room', '피팅룸 거울', 1.5, 'a fitting-room mirror selfie showing the outfit, head out of frame'),
    sub('ootd', '오늘의 옷차림', 3, 'an outfit photo taken by a friend, framed from the neck to the shoes'),
    sub('waist_down', '허리 아래(바지·신발)', 2, 'looking down at their own legs and shoes while standing'),
    sub('seated_outfit', '앉은 옷차림', 1.5, 'sitting on a chair or steps, framed from the shoulders down'),
    sub('gym_mirror', '헬스장 거울', 3, 'a gym mirror selfie in workout clothes showing the upper body and arms, face hidden by the phone'),
    sub('after_run', '러닝 후', 1.5, 'standing in running clothes after a run, framed from the neck down'),
    sub('yoga', '요가·필라테스', 1.5, 'holding a yoga pose on a mat, face turned away from the camera'),
    sub('hiking', '등산복 전신', 1.5, 'full body in hiking clothes on a trail, face turned away'),
    sub('sports_kit', '유니폼', 1.5, 'in a football or basketball kit on a court or pitch, framed from the neck down'),
    sub('beach_rashguard', '해변 래시가드', 1, 'on a beach in a rash guard and shorts, framed from the neck down'),
    sub('silhouette', '실루엣', 2, 'a full-body silhouette against a bright sky or window, no detail visible'),
    sub('shadow', '그림자', 1, 'only the person\'s long shadow on the ground or a wall'),
  ],
  part: [
    sub('hand_cup', '컵 든 손', 3, 'a hand holding a cup of coffee or tea'),
    sub('nails_ring', '네일·반지', 2, 'a hand showing a ring or simple manicure'),
    sub('watch', '시계', 1.5, 'a wrist with a watch'),
    sub('instrument_hand', '악기 치는 손', 1.5, 'hands playing a guitar or piano'),
    sub('sneakers', '운동화 신은 발', 3, 'their own feet in sneakers, seen from above'),
    sub('beach_feet', '해변 맨발', 1.5, 'bare feet at the edge of the waves on a beach'),
    sub('tattoo_arm', '문신 있는 팔', 1, 'a forearm with a small simple tattoo'),
  ],
  group: [
    sub('friends_selfie', '친구들과 셀카', 4, 'a group selfie with two or three friends, heads close together, the account owner holding the phone'),
    sub('two_friends', '친구와 둘이', 4, 'two friends side by side, shoulders touching, the account owner on the left'),
    sub('couple', '연인과', 2, 'a couple standing close, the partner\'s face turned away or partly out of frame'),
    sub('table_group', '식당·카페 모임', 3, 'four or five friends around a restaurant or cafe table, taken by someone at the end of the table'),
    sub('trip_group', '여행 단체 사진', 2, 'a small group of friends posing together outdoors on a trip, taken by a passer-by'),
    sub('family', '가족과', 1.5, 'the account owner with one or two adult family members, standing together'),
    sub('team', '동아리·팀', 1.5, 'a club or sports team lined up in matching casual kit, the account owner near the middle'),
    sub('friends_back', '친구들과 뒷모습', 2, 'three friends seen from behind, arms around each other\'s shoulders'),
  ],
  object: [
    sub('coffee', '커피', 4, 'a cup of coffee on a café table'),
    sub('latte_art', '라테아트', 2, 'latte art in a cup, seen from above'),
    sub('dessert', '디저트', 2.5, 'a dessert on a small plate'),
    sub('home_meal', '집밥', 2, 'a home-cooked meal typical of the persona\'s country on a table'),
    sub('local_dish', '그 나라 대표 음식', 2.5, 'a popular everyday dish of the persona\'s country in a casual restaurant'),
    sub('beer', '맥주잔', 1.5, 'a glass of beer on a bar table'),
    sub('instrument', '악기', 2, 'an acoustic guitar leaning against a wall'),
    sub('camera', '카메라', 1.5, 'a film camera on a desk'),
    sub('book', '책', 2, 'an open book with a drink beside it'),
    sub('game', '게임기·키보드', 1.5, 'a game controller or mechanical keyboard on a desk'),
    sub('art_tools', '그림 도구', 1, 'a sketchbook with pencils and paint'),
    sub('bicycle', '자전거·오토바이', 1.5, 'a parked bicycle or scooter on a street'),
    sub('ball', '축구공·농구공', 1, 'a football on grass'),
    sub('plant', '화분', 1.5, 'a potted plant by a window'),
    sub('flowers', '꽃다발', 2, 'a small bouquet of flowers held in a hand'),
    sub('plush', '인형·피규어', 1.5, 'a soft toy sitting on a bed'),
    sub('single_flower', '꽃 한 송이', 1.5, 'one flower up close (a rose, a tulip or a white peony)'),
    sub('mascot', '마스코트 조형물', 1, 'a big cute mascot statue or costumed character in front of a shop or at a tourist spot, photographed on the street'),
    sub('rain_window', '비 오는 창문', 1.5, 'raindrops on a window with blurred city lights behind'),
    // A fan's picture of a singer or actor they like. Never a real person's face: the image model
    // cannot draw one, and it must not, so the performer stays too small, blurred or turned to recognize.
    sub('fan_goods', '연예인 굿즈', 20, 'a fan\'s things on a desk or held in a hand: a K-pop-style album, a lightstick and a photocard of a performer, the photocard\'s picture small, glare-covered or turned so no face can be made out'),
  ],
  animal: [
    sub('dog', '강아지', 5, 'a pet dog'),
    sub('cat', '고양이', 5, 'a pet cat'),
    sub('rabbit', '토끼', 0.7, 'a pet rabbit'),
    sub('hamster', '햄스터', 0.5, 'a pet hamster'),
    sub('bird', '새', 0.5, 'a pet parrot or budgie'),
    sub('street_cat', '길고양이', 1.5, 'a street cat sitting on a wall or pavement'),
    sub('fish_turtle', '물고기·거북이', 0.3, 'a pet fish or small turtle in a tank'),
  ],
  scenery: [
    sub('sunset', '노을', 1, 'a sunset sky'),
    sub('clouds', '구름', 1.5, 'clouds in a blue sky'),
    sub('night_sky', '밤하늘·달', 1.5, 'the moon in a night sky'),
    sub('sea', '바다 수평선', 2.5, 'the sea and horizon'),
    sub('mountain', '산', 1.5, 'a mountain view from a trail'),
    sub('city_night', '도시 야경', 2.5, 'a city skyline at night'),
    sub('plane_window', '비행기 창밖', 1.5, 'the view out of an airplane window over clouds'),
    sub('alley', '골목', 2, 'a quiet street or alley typical of the persona\'s city'),
    sub('landmark', '여행지', 1.5, 'a famous kind of landmark photographed like a tourist would'),
    sub('fan_concert', '콘서트·팬캠', 10, 'a concert seen from the crowd on a phone: a big lit stage far away, the performers tiny, blurred and unrecognizable under the stage lights, raised lightsticks glowing in the dark foreground'),
  ],
  // Staff (2026-11-28): only drawings with a face; no lettering, color or landscape.
  other: [
    sub('anime_icon', '애니풍 그림', 21, 'an anime-style drawing'),
    sub('sticker_char', '캐릭터 스티커', 0, 'a cute, simple cartoon animal or blob character in the style of a messenger-app sticker, on a plain white background, with two or three hand-drawn words in a speech bubble in the everyday language of {country}'),
    sub('lettering', '글자 이미지', 0, 'a short word or a name in loose hand-lettered script on a soft pastel background'),
    sub('doodle', '낙서풍 자화상', 2, 'a simple hand-drawn doodle self-portrait on paper, in an original style'),
    sub('watercolor', '수채화', 0, 'a small amateur watercolor painting of a landscape'),
    sub('emoji_plain', '단색 배경', 0, 'a plain pastel background with one small simple shape in the center'),
    sub('solid_color', '단색', 0, 'one flat solid color filling the whole square and nothing else: black, white, grey, beige, navy or a soft pastel'),
  ],
}

// ─── 3. Who is in the photo ──────────────────────────────────────────────────

type AncestryKey = 'east_asian' | 'southeast_asian' | 'south_asian' | 'white' | 'black' | 'latino' | 'middle_eastern' | 'mixed'

/** Ancestry mix per persona country: [label for the prompt, ancestry group, weight]. */
const COUNTRY_PEOPLE: Record<string, ReadonlyArray<readonly [string, AncestryKey, number]>> = {
  KR: [['Korean', 'east_asian', 1]],
  JP: [['Japanese', 'east_asian', 1]],
  TW: [['Taiwanese', 'east_asian', 1]],
  CN: [['Chinese', 'east_asian', 1]],
  VN: [['Vietnamese', 'southeast_asian', 1]],
  TH: [['Thai', 'southeast_asian', 1]],
  ID: [['Indonesian', 'southeast_asian', 1]],
  PH: [['Filipino', 'southeast_asian', 1]],
  MY: [['Malay Malaysian', 'southeast_asian', 6], ['Chinese Malaysian', 'east_asian', 3], ['Indian Malaysian', 'south_asian', 1]],
  SG: [['Chinese Singaporean', 'east_asian', 7], ['Malay Singaporean', 'southeast_asian', 2], ['Indian Singaporean', 'south_asian', 1]],
  IN: [['North Indian', 'south_asian', 6], ['South Indian', 'south_asian', 4]],
  US: [['white American', 'white', 55], ['Latino American', 'latino', 19], ['Black American', 'black', 13], ['East Asian American', 'east_asian', 5], ['South Asian American', 'south_asian', 3], ['mixed-race American', 'mixed', 5]],
  CA: [['white Canadian', 'white', 65], ['East Asian Canadian', 'east_asian', 12], ['South Asian Canadian', 'south_asian', 10], ['Black Canadian', 'black', 5], ['mixed-race Canadian', 'mixed', 8]],
  GB: [['white British', 'white', 80], ['British South Asian', 'south_asian', 9], ['Black British', 'black', 5], ['mixed-race British', 'mixed', 6]],
  AU: [['white Australian', 'white', 75], ['East Asian Australian', 'east_asian', 12], ['South Asian Australian', 'south_asian', 6], ['mixed-race Australian', 'mixed', 7]],
  FR: [['white French', 'white', 78], ['French of North African descent', 'middle_eastern', 12], ['Black French', 'black', 7], ['mixed-race French', 'mixed', 3]],
  DE: [['white German', 'white', 85], ['German of Turkish descent', 'middle_eastern', 10], ['mixed-race German', 'mixed', 5]],
  ES: [['Spanish', 'white', 9], ['Spanish with olive skin', 'latino', 1]],
  IT: [['Italian', 'white', 1]],
  BR: [['white Brazilian', 'white', 43], ['mixed-race (pardo) Brazilian', 'mixed', 45], ['Black Brazilian', 'black', 10], ['Japanese Brazilian', 'east_asian', 2]],
  MX: [['Mexican mestizo', 'latino', 9], ['light-skinned Mexican', 'white', 1]],
  AR: [['Argentine of European descent', 'white', 8], ['Argentine mestizo', 'latino', 2]],
  TR: [['Turkish', 'middle_eastern', 1]],
  RU: [['Russian', 'white', 9], ['Tatar Russian', 'mixed', 1]],
  SA: [['Saudi', 'middle_eastern', 1]],
  AE: [['Emirati', 'middle_eastern', 4], ['Arab expat in the UAE', 'middle_eastern', 3], ['South Asian expat in the UAE', 'south_asian', 3]],
  KZ: [['Kazakh', 'east_asian', 7], ['Russian Kazakhstani', 'white', 3]],
  UZ: [['Uzbek', 'mixed', 9], ['Russian Uzbekistani', 'white', 1]],
}

/**
 * Family names that point to an ancestry. In a country with several ancestry
 * groups the pick leans toward the one the persona's name suggests, so
 * "Jessica Lee" is not drawn as someone a reader would not expect.
 */
const NAME_ANCESTRY_HINTS: ReadonlyArray<readonly [RegExp, AncestryKey]> = [
  [/\b(lee|kim|park|choi|jung|kang|chen|wang|zhang|liu|li|lin|wu|huang|yang|zhao|chan|wong|ng|tanaka|sato|suzuki|yamamoto|nakamura|kobayashi|watanabe|ito)\b/i, 'east_asian'],
  [/\b(nguyen|tran|pham|le|vo|santos|reyes|cruz|dela cruz|bautista|wijaya|suharto|siti|putri)\b/i, 'southeast_asian'],
  [/\b(patel|singh|kumar|sharma|gupta|khan|reddy|iyer|nair|shah|mehta|kaur|das|begum|ahmed)\b/i, 'south_asian'],
  [/\b(garcia|martinez|rodriguez|lopez|hernandez|gonzalez|perez|sanchez|ramirez|torres|flores|rivera|gomez|diaz|morales|silva|souza|oliveira)\b/i, 'latino'],
  [/\b(yilmaz|kaya|demir|sahin|celik|ozturk|benali|haddad|mansour|hassan)\b/i, 'middle_eastern'],
]
const NAME_ANCESTRY_BOOST = 20

/**
 * How people from one country tend to look, style themselves and dress.
 * Without it the image model draws every East Asian woman with the same
 * Korean-style face and makeup (a "Japanese woman" came out looking Korean or
 * Chinese until her makeup, hair and clothes were spelled out, 2026-10). Only
 * used for the country's majority ancestry; trends, not rules, so each line
 * says "often".
 */
type CountryLook = { face?: string; makeup?: string; hair?: { female?: string; male?: string }; dress?: { female?: string; male?: string } }
const COUNTRY_LOOKS: Record<string, CountryLook> = {
  JP: {
    face: 'unmistakably Japanese features',
    makeup: 'Japanese-style makeup: a matte, soft-focus base, pink blush placed high right under the eyes and a touch across the nose, visible but not heavy, a little shimmer on the under-eye puffiness, brown mascara and thin brown liner, softly arched light-brown brows, a filled-in coral or red-brown lip following the natural lip shape (not a gradient lip)',
    hair: { female: 'often dyed a soft milk-tea or ash brown, often a bob with inward-curled ends or see-through bangs', male: 'often a soft mushroom or center-parted cut, sometimes dyed light brown' },
    dress: { female: 'the loose, layered Japanese everyday style in muted earth tones', male: 'the loose, layered Japanese everyday style in muted tones' },
  },
  KR: {
    face: 'unmistakably Korean features',
    makeup: 'Korean-style makeup: a fresh, lightly luminous base that still shows skin texture, straight soft brows, a hint of blush on the apples of the cheeks, a gradient lip',
    hair: { female: 'anything from a blunt bob or a wolf cut to a loose perm or long layers', male: 'often a comma-hair or down-perm cut' },
    dress: { female: 'a Korean everyday style of her own, whether sporty, vintage, street or clean', male: 'a Korean everyday style of his own, whether sporty, street or clean, with a relaxed fit' },
  },
  CN: {
    face: 'unmistakably Chinese features',
    makeup: 'Chinese-style makeup: a smooth matte base, defined straight brows, eyeliner that lifts slightly at the outer corner, a full, solid red or rose lip',
    hair: { female: 'often long and straight, or with soft curtain bangs', male: 'often short with a textured top' },
  },
  TW: {
    face: 'unmistakably Taiwanese features',
    makeup: 'Taiwanese-style makeup: light and fresh, a thin base, soft natural brows, a sheer pink lip',
    hair: { female: 'often shoulder-length with thin bangs', male: 'often short and neat' },
  },
  TH: {
    face: 'unmistakably Thai features',
    makeup: 'Thai-style makeup: a light, fresh base, defined brows, soft warm bronze eyeshadow, a rosy or peach lip',
    dress: { female: 'light clothes for hot weather', male: 'light clothes for hot weather' },
  },
  VN: {
    face: 'unmistakably Vietnamese features',
    makeup: 'Vietnamese-style makeup: a light base, natural brows, a coral or red lip',
    dress: { female: 'light clothes for warm weather', male: 'light clothes for warm weather' },
  },
  ID: {
    face: 'unmistakably Indonesian features',
    makeup: 'Indonesian-style makeup: a matte base, defined brows, a warm nude or brick lip',
    dress: { female: 'light clothes for hot weather, sometimes a hijab', male: 'light clothes for hot weather' },
  },
  PH: {
    face: 'unmistakably Filipino features',
    makeup: 'Filipino-style makeup: a light, fresh base, peachy blush, a nude or rosy lip',
    dress: { female: 'light clothes for hot weather', male: 'light clothes for hot weather' },
  },
}

const SKIN_TONES: Record<AncestryKey, readonly Option[]> = {
  east_asian: [['fair', 3, 'fair skin'], ['light', 4, 'light skin'], ['light_medium', 2, 'light-medium skin'], ['tan', 1, 'lightly tanned skin']],
  southeast_asian: [['light_medium', 3, 'light-medium skin'], ['tan', 4, 'tan skin'], ['brown', 3, 'brown skin']],
  south_asian: [['medium', 3, 'medium-brown skin'], ['brown', 4, 'brown skin'], ['deep', 3, 'deep brown skin']],
  white: [['fair', 3, 'fair skin'], ['light', 4, 'light skin'], ['freckled', 1.5, 'light freckled skin'], ['tan', 1.5, 'lightly tanned skin']],
  black: [['brown', 3, 'brown skin'], ['deep', 4, 'deep brown skin'], ['dark', 3, 'dark skin']],
  latino: [['light', 2, 'light skin'], ['olive', 4, 'olive skin'], ['tan', 3, 'tan skin'], ['brown', 2, 'brown skin']],
  middle_eastern: [['light', 3, 'light skin'], ['olive', 5, 'olive skin'], ['tan', 2, 'tan skin']],
  mixed: [['light_medium', 3, 'light-medium skin'], ['tan', 4, 'tan skin'], ['brown', 3, 'brown skin']],
}

const NATURAL_HAIR: Record<AncestryKey, readonly Option[]> = {
  east_asian: [['black', 7, 'black'], ['dark_brown', 3, 'dark brown']],
  southeast_asian: [['black', 8, 'black'], ['dark_brown', 2, 'dark brown']],
  south_asian: [['black', 8, 'black'], ['dark_brown', 2, 'dark brown']],
  white: [['dark_brown', 3, 'dark brown'], ['light_brown', 3, 'light brown'], ['blonde', 2, 'blonde'], ['red', 0.6, 'red'], ['black', 1, 'black']],
  black: [['black', 9, 'black'], ['dark_brown', 1, 'dark brown']],
  latino: [['black', 5, 'black'], ['dark_brown', 4, 'dark brown'], ['light_brown', 1, 'light brown']],
  middle_eastern: [['black', 5, 'black'], ['dark_brown', 4, 'dark brown'], ['light_brown', 1, 'light brown']],
  mixed: [['black', 5, 'black'], ['dark_brown', 4, 'dark brown'], ['light_brown', 1, 'light brown']],
}

const DYED_HAIR: readonly Option[] = [
  ['brown_dye', 4, 'dyed warm brown'], ['ash', 2.5, 'dyed ash grey-brown'], ['blonde_dye', 2, 'bleached blonde'],
  ['pink', 0.7, 'dyed pastel pink'], ['blue', 0.5, 'dyed dark blue'], ['red_dye', 1, 'dyed wine red'],
]



const SKIN_FEATURES: readonly Option[] = [
  ['clear', 5, 'ordinary, clear skin'], ['freckles', 1, 'a few freckles'], ['mole', 1.5, 'a small mole on the cheek'],
  ['acne_marks', 1.5, 'faint acne marks'], ['flush', 1, 'slightly flushed cheeks'], ['fine_lines', 1, 'faint lines around the eyes'],
]

/**
 * A profile picture is the best photo someone has of themself, so most look
 * at least likable. Ordinary and pleasant faces get untypical traits from
 * face-anatomy.ts. A striking face gets no features at all: every attempt to
 * spell out an untypical beauty feature by feature broke the face's harmony
 * (50 to 90 at best), while asking for an untypical, overwhelming beauty in
 * the abstract and letting the model choose scored 80 to 85 and did not look
 * typical (2026-10). An impression word ("fox-like") raised it to 95 but
 * pulled it back toward the typical face; saying the proportions are a real
 * person's that no one would take for AI made the nose and face shape less
 * typical (90), and one mild trait such as slightly wide-set eyes kept 95
 * while easing the typical look (see STRIKING for where it settled).
 */
// Staff (2026-11-12): more good-looking accounts; half were striking. Staff (2026-11-24): striking
// faces all came out the idol face, and an everyday pretty East Asian face was rare; now 30 %.
const ATTRACTIVENESS: readonly Option[] = [
  ['ordinary', 15, 'an ordinary-looking person'],
  ['pleasant', 55, 'a likable, pretty face'],
  ['striking', 30, ''],
]

/**
 * How a striking face is asked for, settled over many scored drafts
 * (2026-10): a distinctive look in the abstract, an impression word, and
 * natural asymmetry with flyaway hair (95, not typical). Saying the
 * proportions are a real person's lowered beauty without making the face
 * less typical once the asymmetry was there (85), and named eye or lip
 * traits made it more typical (100 but typical).
 */
const STRIKING = 'not the typical AI beauty: a distinctive look of their own, and still overwhelmingly beautiful, the kind of face people turn to look at; the distinctiveness adds to the beauty, never takes away from it'

/**
 * Always added to a striking face. With them the same prompt scored 95 and
 * was no longer typical; without them it came out typical (2026-10). The
 * asymmetry works on the face itself; the flyaways were tested together
 * with it and stay with it.
 */
const STRIKING_REAL_FACE = 'the slight natural asymmetry of a real face: one eye a touch smaller or one brow a little higher; hair with a little natural unevenness, not silky or uniform'

/** The overall impression of a striking face, the way Koreans describe faces (고양이상, 강아지상 …). */
const IMPRESSIONS: Record<'female' | 'male', readonly Option[]> = {
  female: [
    // Sharp or cool impressions kept the subtle details visible; sweet, bubbly ones matched the model's own
    // cute beauty and absorbed them (2026-10), so they are picked less.
    ['cat', 3, 'cat-like'], ['fox', 3, 'fox-like'], ['chic', 2.5, 'chic and cool'], ['graceful', 2, 'graceful and elegant'], ['exotic', 1.2, 'a little exotic'],
    ['innocent', 1.2, 'innocent and clear'], ['puppy', 0.8, 'puppy-like and sweet'], ['rabbit', 0.6, 'rabbit-like and lively'],
    ['bright', 0.6, 'bright and bubbly'], ['dreamy', 0.8, 'soft and dreamy'],
  ],
  male: [
    ['puppy', 2, 'puppy-like and warm'], ['cat', 1.5, 'cat-like'], ['wolf', 1.2, 'sharp and wolfish'], ['gentle', 2, 'gentle and calm'],
    ['boyish', 1.5, 'boyish and bright'], ['chic', 1.5, 'chic and cool'], ['rugged', 1, 'rugged and manly'], ['dreamy', 1, 'soft and dreamy'],
  ],
}

/** What people notice first about the face; gives it a specific appeal without averaging it. */
const CHARM_POINTS: readonly Option[] = [
  ['eye_smile', 3, 'the way the eyes curve into crescents when smiling'], ['wide_smile', 2.5, 'a wide, slightly lopsided smile showing the upper teeth, one slightly uneven'],
  ['dimples', 1.5, 'dimples when smiling'], ['clear_skin', 1.5, 'clear skin with a natural flush'], ['beauty_mark', 1.5, 'a small beauty mark near the eye or lip'],
  ['brows', 1.5, 'expressive brows'], ['gaze', 1.5, 'a calm, direct gaze'], ['snaggle', 1, 'a small snaggletooth when smiling'], ['neck', 1, 'a long neck and clean jawline'],
  ['lip_corners', 1.5, 'mouth corners that turn up naturally even at rest'],
]

const HAIR_LENGTH: Record<'female' | 'male', readonly Option[]> = {
  female: [['short', 1.5, 'short'], ['bob', 3.5, 'chin-length bob'], ['medium', 3.5, 'shoulder-length'], ['long', 2.5, 'long'], ['very_long', 0.5, 'very long']],
  male: [['buzz', 1.5, 'buzz-cut'], ['short', 5, 'short'], ['medium', 2.5, 'medium-length'], ['long', 0.7, 'long'], ['thinning', 0.5, 'thinning']],
}

const HAIR_STYLE: Record<'female' | 'male', readonly Option[]> = {
  female: [
    ['straight', 2.5, 'straight hair worn down'], ['wavy', 2, 'loosely waved hair'], ['curly', 1.5, 'curly hair'], ['ponytail', 2.5, 'hair in a ponytail'],
    ['bun', 2, 'hair in a messy bun'], ['braid', 1, 'hair in a braid'], ['half_up', 1.5, 'hair half tied up with a scrunchie'], ['low_tie', 2, 'hair loosely tied back'],
    ['claw_clip', 2, 'hair twisted up in a lopsided bun with a claw clip'], ['perm', 1.5, 'a loose wavy perm'], ['wolf', 1.2, 'a layered, slightly grown-out wolf cut'],
    ['tucked', 2, 'hair tucked behind one ear with a plain bobby pin'], ['roots', 1, 'dyed hair with the roots grown out'],
  ],
  male: [
    ['neat', 3, 'neatly cut hair'], ['messy', 3, 'slightly messy hair'], ['side_part', 2.5, 'side-parted hair'], ['fringe', 2.5, 'hair with a fringe over the forehead'],
    ['wavy', 1.5, 'wavy hair'], ['curly', 1, 'curly hair'], ['slicked', 1, 'hair pushed back'], ['tied', 0.5, 'hair tied back'],
  ],
}

/** Hairstyles that need hair long enough to tie. */
const TIED_STYLES = new Set(['ponytail', 'bun', 'braid', 'half_up', 'low_tie', 'claw_clip', 'tied'])

const FACIAL_HAIR: readonly Option[] = [
  ['none', 6, 'clean-shaven'], ['stubble', 2, 'light stubble'], ['mustache', 0.6, 'a mustache'], ['beard', 1, 'a short beard'], ['full_beard', 0.4, 'a full beard'],
]

/** Men have no makeup axis, so their faces drift to the flawless idol look; real grooming states pull them back. */
const MALE_GROOMING: readonly Option[] = [
  ['bare', 3, 'an ungroomed, everyday face: no skincare glow, a little natural redness around the nose and cheeks'],
  ['shave', 2, 'a faint razor shadow along the jaw and upper lip'],
  ['acne', 1.5, 'a few faint old acne marks on the cheeks'],
  ['tan', 1, 'a slightly uneven tan from being outside'],
  ['brows', 2, 'thick, untrimmed natural brows'],
  ['tired', 1.5, 'slightly tired eyes with faint dark circles'],
]

/** Facial hair in East and Southeast Asia: young men are mostly clean-shaven. */
const FACIAL_HAIR_ASIAN: readonly Option[] = [
  ['none', 9, 'clean-shaven'], ['stubble', 2, 'light stubble'], ['mustache', 0.1, 'a mustache'], ['beard', 0.3, 'a short beard'], ['full_beard', 0.05, 'a full beard'],
]

/** Real Korean men's cuts, more specific than the generic table. */
const KR_MALE_HAIR_STYLE: readonly Option[] = [
  ['garma', 3, 'a side-parted soft wave perm (Korean garma perm)'], ['shadow', 2.5, 'a loose, textured shadow perm with a fringe'],
  ['leaf', 2, 'a leaf cut with the fringe swept to both sides'], ['dandy', 2.5, 'a plain dandy cut with a straight fringe'],
  ['two_block', 2, 'a two-block cut, short at the sides'], ['down_perm', 1.5, 'a down-perm, sides pressed flat'], ['messy', 1.5, 'slightly messy, grown-out hair'],
]

/**
 * Makeup shapes the face the model draws: with full makeup it reaches for the
 * typical idol face (defined eyes, glossy lips), and an almost bare face came
 * out clearly untypical while still pretty (2026-10). So bare and minimal
 * faces are common, as they are in real selfies.
 */
const MAKEUP: readonly Option[] = [
  ['none', 3, 'no makeup'], ['minimal', 3.5, 'almost no makeup: sunscreen, brows filled in lightly, a lip balm'],
  ['light', 2.5, 'light everyday makeup'], ['regular', 1.5, 'everyday makeup'], ['bold', 0.6, 'a bolder look with smudged liner and a matte lip'],
]

/** Makeup levels too light to carry a country makeup style. */
const BARE_MAKEUP = new Set(['none', 'minimal'])

const ACCESSORIES: readonly Option[] = [
  ['none', 10, ''], ['horn_glasses', 2, 'thick-framed glasses'], ['metal_glasses', 2, 'thin metal-framed glasses'], ['earrings', 1.5, 'small earrings'],
  ['necklace', 1, 'a thin necklace'], ['cap', 1.5, 'a baseball cap'], ['beanie', 1, 'a beanie'], ['bucket_hat', 0.7, 'a bucket hat'],
  ['headphones', 1, 'headphones around the neck'], ['piercing', 0.4, 'an ear piercing'], ['hairband', 0.5, 'a hairband'],
]

const BUILD: Record<'female' | 'male', readonly Option[]> = {
  female: [
    ['slim', 3, 'a slim build'], ['petite', 2, 'a petite, slight build'], ['average', 4, 'an average build'], ['toned', 2, 'a toned, athletic build'],
    ['curvy', 2, 'a curvy build'], ['strong_legs', 1, 'strong legs'], ['plump', 1.5, 'a soft, plump build'],
  ],
  male: [
    ['skinny', 1.5, 'a skinny build'], ['slim', 3, 'a slim build'], ['average', 4, 'an average build'], ['broad', 2, 'broad shoulders'],
    ['gym', 2, 'a gym-trained, muscular build'], ['belly', 1.5, 'a bit of a belly'], ['large', 1, 'a large, heavy build'],
  ],
}

const HEIGHT: readonly Option[] = [['short', 2, 'on the short side'], ['average', 5, 'of average height'], ['tall', 2, 'on the tall side']]
/** How the body is held in a back or body photo. */
const POSTURE: readonly Option[] = [
  ['upright', 2, 'standing upright'], ['slouch', 1.5, 'slouching a little'], ['lean', 2, 'weight on one leg, one hip out'], ['relaxed', 2, 'in a relaxed stance'],
  ['foot_pop', 1, 'one foot popped up behind'], ['walking', 2, 'caught mid-step while walking'], ['wall_lean', 1.5, 'leaning back against a wall'],
  ['railing', 1, 'leaning forward on a railing'], ['stairs', 1.2, 'sitting on steps, knees together'], ['squat', 1, 'squatting low, arms resting on the knees'],
  ['cross_legged', 1, 'sitting cross-legged on the floor'], ['hug_knees', 0.8, 'sitting with the knees pulled up and the arms around them'],
  ['bed_stomach', 0.6, 'lying on the stomach on a bed, feet up'], ['chair_turned', 0.8, 'sitting sideways on a chair, one arm over the backrest'],
  ['twirl', 0.6, 'mid-turn, the clothes and hair swinging'], ['stretch', 0.6, 'stretching the arms up overhead'], ['curb', 0.8, 'sitting on a curb or low ledge'],
]

/** Back photos where the person is simply standing, so a posture can be added. */
const BACK_STANDING_SUBTYPES = new Set(['sea_gaze', 'sunset_gaze', 'window_gaze', 'viewpoint', 'travel_landmark', 'head_shoulders', 'far_small'])
/** Standing postures that fit a back photo. */
const BACK_POSTURES = POSTURE.filter((option) => ['upright', 'slouch', 'lean', 'relaxed', 'foot_pop', 'railing', 'stretch'].includes(option[0]))

/**
 * Expressions written as what the face does (brows, eyes, mouth, nose,
 * cheeks), not as emotion names: "surprised" alone gives one stock face,
 * while real profile photos show many different surprises, smiles and pouts.
 */
const EXPRESSIONS: readonly Option[] = [
  // Smiles
  ['slight_smile', 3, 'a slight closed-lip smile'], ['half_smile', 2, 'a half smile lifting one corner of the mouth'],
  ['eye_smile', 2.5, 'a smile that reaches the eyes, the eyes curving into crescents'], ['grin', 1.5, 'a wide, easy grin showing the teeth'],
  ['shy_smile', 1.5, 'a shy smile with the chin dipped and the eyes glancing up'], ['cool_smile', 1.2, 'a faint smile in the mouth only, the eyes calm and cool'],
  ['laugh', 1.5, 'caught laughing, mouth open, eyes squeezed nearly shut'], ['holding_laugh', 1, 'trying not to laugh, lips pressed together, cheeks pushed up'],
  ['smirk', 0.8, 'a teasing smirk, one brow slightly raised'],
  // Neutral and cool
  ['neutral', 2.5, 'a neutral, relaxed face'], ['blank_stare', 1.5, 'a blank stare into the lens, lips slightly parted'],
  ['unimpressed', 0.8, 'chin slightly lifted, eyelids half lowered, unimpressed'], ['side_eye', 0.8, 'eyes slid sideways toward the lens without turning the head'],
  ['serious', 1, 'a serious look, the jaw relaxed'], ['dreamy', 1, 'a dreamy, unfocused gaze, lips relaxed'],
  // Surprises
  ['small_o', 0.8, 'brows up and lips parted in a small "o"'], ['mock_shock', 0.6, 'a mock-shocked face, mouth wide open'],
  ['startled', 0.6, 'eyes a little wide, mouth closed, mildly startled'], ['mid_blink', 0.5, 'caught mid-blink, eyes half shut'],
  // Pouts and playful faces
  ['pout', 1.2, 'lips pushed out in a small pout'], ['puffed', 0.8, 'cheeks puffed out with air'], ['kissy', 0.6, 'lips puckered as if blowing a kiss'],
  ['tongue', 0.8, 'the tip of the tongue poking out at one side'], ['wink', 1, 'winking with one eye, the mouth smiling'],
  ['lip_bite', 0.6, 'lightly biting the lower lip'], ['nose_scrunch', 0.8, 'a small playful pout'], ['raised_brow', 0.6, 'one eyebrow raised'],
  ['sulk', 0.6, 'a pretend sulk, the lower lip out and brows drawn together'], ['squint_sun', 0.8, 'squinting a little against the sun'],
  // In the middle of something
  ['talking', 0.8, 'mid-sentence, the mouth half open as if talking'], ['sleepy', 0.8, 'sleepy, heavy eyelids, just woken up'],
  ['eyes_closed', 0.7, 'eyes closed, smiling softly'], ['eating', 0.5, 'mid-bite, eating'], ['yawn', 0.3, 'caught mid-yawn'],
]

/** Hands in a face photo. Keys in TWO_HAND_POSES need both hands, so a selfie cannot take them. */
const HAND_POSES: readonly Option[] = [
  ['none', 7, ''], ['peace', 1.5, 'making a peace sign'], ['peace_chin', 0.8, 'a peace sign under the chin'], ['finger_heart', 0.8, 'making a finger heart'],
  ['chin', 1.2, 'chin resting on a hand'], ['fist_chin', 0.6, 'chin propped on a loose fist'], ['cheek', 0.7, 'a finger pressed to the cheek'],
  ['hair', 1, 'a hand pushing the hair back'], ['tuck_hair', 1.2, 'tucking hair behind one ear'], ['earring', 0.6, 'touching an earring'],
  ['cover_mouth', 1, 'a hand resting lightly near the mouth'], ['sweater_paw', 0.8, 'a sleeve pulled over the hand, held near the face'],
  ['head_top', 0.6, 'a hand resting on top of the head'], ['shade_eyes', 0.5, 'a hand shading the eyes from the sun'],
  ['glasses', 0.6, 'pushing up a pair of glasses'], ['collar', 0.6, 'fiddling with the neckline of the top'], ['straw', 0.8, 'sipping a drink through a straw'],
  ['cup', 1.2, 'holding a cup'], ['food', 0.6, 'holding a snack up near the face'], ['flower', 0.5, 'holding a flower near the face'],
  ['point', 0.5, 'pointing at the camera'], ['pocket', 1, 'a hand in a pocket'], ['arms_crossed', 0.6, 'arms crossed'],
  ['cheeks_cupped', 0.6, 'both hands cupping the cheeks'], ['frame_face', 0.4, 'both hands framing the face'], ['hood_strings', 0.5, 'both hands pulling the hood strings'],
]

/** Head angle in a face photo; most photos tilt the head somehow. */
const HEAD_POSES: readonly Option[] = [
  ['straight', 3, ''], ['tilt', 3, 'the head tilted to one side'], ['chin_down', 1.5, 'chin tucked down, looking up at the lens'],
  ['chin_up', 1, 'chin raised a little'], ['lean_in', 1, 'leaning in toward the camera'], ['lean_back', 1, 'leaning back against something'],
  ['shoulder', 0.8, 'the cheek resting against the raised shoulder'], ['turned', 1.2, 'the body turned away, the face turned back to the lens'],
]

/** What the body does when a face photo shows it from the waist down. */
const FRAMED_BODY_POSES: readonly Option[] = [
  ['standing', 3, ''], ['sitting_table', 2, 'sitting at a table, elbows on it'], ['sitting_floor', 1, 'sitting on the floor'], ['stairs', 1, 'sitting on steps'],
  ['squat', 0.8, 'squatting low'], ['walking', 1.2, 'walking toward the camera'], ['wall_lean', 1.2, 'leaning against a wall'], ['bed', 0.8, 'sitting on a bed with the legs folded'],
]

const OUTFITS: Record<'everyday' | 'fitted' | 'sport', readonly Option[]> = {
  everyday: [
    ['tshirt', 4, 'a plain T-shirt'], ['hoodie', 3, 'a hoodie'], ['sweatshirt', 2.5, 'a sweatshirt'], ['shirt', 2.5, 'a casual button-up shirt'],
    ['knit', 2.5, 'a knit sweater'], ['coat', 1.5, 'a coat'], ['blazer', 1, 'a blazer'], ['dress', 1.5, 'a simple dress'], ['denim_jacket', 1.5, 'a denim jacket'],
    ['puffer', 1, 'a padded jacket'], ['scarf', 0.7, 'a sweater with a scarf'], ['suit', 0.7, 'office clothes with a lanyard'], ['uniform', 0.4, 'a work uniform'],
    ['oversized', 1.5, 'oversized streetwear'], ['vintage', 0.8, 'vintage-style clothes'], ['all_black', 1, 'all-black clothes'], ['band_tee', 0.7, 'a faded band T-shirt with no readable text'],
    ['pajamas', 0.6, 'comfortable home clothes'], ['sleeveless', 0.8, 'a sleeveless top'], ['traditional', 0.4, 'the traditional dress of their country'],
    ['jersey', 1, 'an oversized vintage football jersey with no readable text'], ['fleece', 1, 'a half-zip fleece'], ['windbreaker', 1, 'a nylon windbreaker'],
    ['leather', 0.8, 'a worn leather jacket over a striped tee'], ['rugby', 0.6, 'a striped rugby shirt'], ['cardigan', 1, 'a cardigan over a plain top'],
  ],
  fitted: [
    ['jeans_tee', 3, 'a tucked-in T-shirt and jeans'], ['slim_knit', 2, 'a fitted knit top and trousers'], ['crop', 1.5, 'a cropped top and high-waisted trousers'],
    ['leggings', 1.5, 'leggings and a loose top'], ['fitted_dress', 1.5, 'a fitted everyday dress'], ['slacks_shirt', 2, 'a shirt and slacks'],
    ['shorts_tee', 1.5, 'shorts and a T-shirt'], ['oversized', 2, 'an oversized top and wide trousers'], ['coat_layer', 1, 'a long coat over a simple outfit'],
  ],
  sport: [
    ['gym', 4, 'gym clothes'], ['running', 2.5, 'running clothes'], ['yoga', 1.5, 'yoga clothes'], ['hiking', 1.5, 'hiking clothes'],
    ['kit', 1.5, 'a plain sports kit with no logo'], ['rashguard', 1, 'a rash guard and board shorts'],
  ],
}

/** Outfit keys only picked for a woman. */
const FEMALE_ONLY_OUTFITS = new Set(['dress', 'fitted_dress', 'crop', 'leggings'])

/** Outfits too warm for countries whose dress note asks for light clothes. */
const WARM_OUTFITS = new Set(['hoodie', 'sweatshirt', 'knit', 'coat', 'puffer', 'scarf', 'fleece', 'leather', 'cardigan', 'coat_layer', 'slim_knit', 'blazer', 'suit'])

function outfitsFor(options: readonly Option[], gender: 'female' | 'male' | null, persona?: AvatarPersona): readonly Option[] {
  const look = COUNTRY_LOOKS[(persona?.country ?? '').toUpperCase()]
  const hot = gender ? /light clothes/.test(look?.dress?.[gender] ?? '') : false
  // Traditional dress only where the country's look is known to include one in everyday photos.
  return options.filter((option) => (gender === 'female' || !FEMALE_ONLY_OUTFITS.has(option[0])) && !(hot && WARM_OUTFITS.has(option[0])) && !(option[0] === 'traditional' && !look))
}

// ─── 4. How it was shot, and where ───────────────────────────────────────────

const SHOOTERS: readonly Option[] = [
  // Fewer selfies (staff, 2026-11-25): a selfie cannot be taken from far away.
  ['selfie', 3, 'a front-camera selfie held at arm\'s length'], ['friend', 5, 'taken by a friend standing a few steps away'],
  ['candid', 3.5, 'a candid shot, the subject not posing'], ['timer', 1, 'taken with a timer, the phone propped on something'],
  ['group_crop', 1, 'cropped out of a group photo, part of someone else\'s shoulder at the edge'],
]

// Spread wide on purpose: nearly every picture came out at the same chest-up distance (staff, 2026-11-23).
const DISTANCES: readonly Option[] = [
  ['extreme_closeup', 1.5, 'very close: the face fills most of the frame, the top of the head or the chin cut off by the edge'],
  ['closeup', 2.5, 'a close-up of the face'], ['shoulders', 3, 'framed from the shoulders up'], ['chest', 2.5, 'framed from the chest up'],
  // Far shots much more often (staff, 2026-11-25: almost every face came out the same size).
  ['waist', 2, 'framed from the waist up'], ['knees', 2, 'framed from the knees up, taken from a few meters away'],
  ['full', 3, 'a full-body shot, the face small in the frame'],
  ['far', 5, 'taken from far away: the person small in a wide view of the place, from across the street or the room, zoomed in a little so the background looks compressed'],
]
/** Distances an arm's length cannot reach. */
const BEYOND_ARM = new Set(['knees', 'full', 'far'])
/** Distances that show the body below the waist. */
const BODY_DISTANCES = new Set(['waist', 'knees', 'full', 'far'])

const COMPOSITIONS: readonly Option[] = [
  ['centered', 4, 'subject centered'], ['off_center', 3, 'subject off to one side'], ['tilted', 1.5, 'the frame slightly tilted'], ['cut_off', 1.5, 'the top of the head cut off by the frame'],
]

/**
 * Phone photos only: film, instant, photo-booth, DSLR and ID-photo looks
 * fought the phone-camera realism lines and read as staged.
 */
const QUALITIES: readonly Option[] = [
  ['new_phone', 5, 'shot on a recent smartphone'], ['old_phone', 1, 'shot on an older smartphone, slightly soft'],
  ['front_cam', 2, 'mild front-camera wide-angle distortion'],
]

/** Color filters fought the true-to-life color line; black and white is the one kept, as people do use it. */
const FILTERS: readonly Option[] = [
  ['none', 12, 'no filter'], ['bw', 0.8, 'black and white'],
]

// Evening light is kept rare: profile pictures had turned mostly sunsets and late-afternoon sun (staff, 2026-11).
const LIGHTING: readonly Option[] = [
  ['daylight', 5, 'ordinary daylight'], ['window', 3, 'soft light from a window'], ['golden', 0.6, 'low evening sun'], ['fluorescent', 2, 'flat indoor fluorescent light'],
  ['warm_lamp', 2, 'warm indoor lamp light'], ['night', 1.2, 'at night under street lamps and city lights'], ['neon', 0.8, 'colored neon light at night'],
  ['overcast', 1.5, 'grey overcast light'], ['screen', 0.4, 'lit only by a screen in a dark room'],
  ['side_sun', 1, 'low late-afternoon sun from one side, warm on one side of the person and on the wall or street behind, the other side in soft shade'],
  ['backlit_shade', 1.5, 'late afternoon in shade with the bright sky behind as the main light, so the person is slightly backlit: the face a little darker and duller than the sky and as lit as the shade around it, the sky blown out to near white'],
]

const FLAWS: readonly Option[] = [
  ['none', 5, ''], ['soft_focus', 2, 'focus slightly missed'], ['slight_blur', 1.5, 'a little motion blur'], ['overexposed', 1, 'slightly overexposed highlights'],
  ['mirror_smudge', 1, 'smudges on the mirror or lens'], ['clutter', 2, 'an ordinary lived-in background, a little untidy'],
]

type ShotEnv = 'indoor' | 'outdoor' | 'any'
const INDOOR_ONLY_LIGHT = new Set(['window', 'fluorescent', 'warm_lamp', 'screen'])
const OUTDOOR_ONLY_LIGHT = new Set(['golden', 'overcast', 'neon', 'backlit_shade', 'night', 'side_sun'])

function lightingFor(env: ShotEnv): readonly Option[] {
  if (env === 'indoor') return LIGHTING.filter((option) => !OUTDOOR_ONLY_LIGHT.has(option[0]))
  if (env === 'outdoor') return LIGHTING.filter((option) => !INDOOR_ONLY_LIGHT.has(option[0]))
  return LIGHTING
}

/** Mirror smudges only make sense in a mirror shot. */
function flawsFor(mirror: boolean): readonly Option[] {
  return mirror ? FLAWS : FLAWS.filter((option) => option[0] !== 'mirror_smudge')
}

const LOCATIONS: Record<'indoor' | 'outdoor' | 'mirror', readonly Option[]> = {
  indoor: [
    ['bedroom', 4, 'in their bedroom'], ['living_room', 2, 'in a living room'], ['desk', 2, 'at a desk at home'], ['cafe', 4, 'in a café'],
    ['restaurant', 2, 'in a casual restaurant'], ['bar', 1, 'in a dim bar'], ['office', 1.5, 'in an office'], ['classroom', 1, 'in a classroom'],
    ['library', 0.8, 'in a library'], ['car', 1.5, 'in the driver\'s or passenger seat of a car'], ['subway', 1, 'on a train or subway'], ['white_wall', 1.5, 'against a plain wall'],
  ],
  outdoor: [
    ['street', 4, 'on an ordinary street of their city'], ['alley', 2, 'in a narrow side street'], ['park', 3, 'in a park'], ['riverside', 1.5, 'by a river'],
    ['beach', 2, 'on a beach'], ['mountain', 1.5, 'on a mountain trail'], ['rooftop', 1, 'on a rooftop'], ['market', 1, 'at a street market'],
    ['campus', 1, 'on a university campus'], ['night_street', 1.5, 'on a city street at night'], ['flower_field', 0.8, 'near flowering trees or a flower field'],
    ['travel_city', 1.5, 'on a street in a foreign city, as a tourist'], ['festival', 0.6, 'at an outdoor festival'], ['stadium', 0.5, 'in stadium stands'],
  ],
  // Anywhere with a mirror or a reflection, not mostly at home (mirror-places.ts).
  mirror: MIRROR_PLACES,
}

const ANIMAL_SHOTS: readonly Option[] = [
  ['face', 4, 'a close-up of its face looking at the camera'], ['sleeping', 3, 'asleep, curled up'], ['held', 2, 'held in a person\'s arms, only the hands and arms visible'],
  ['walk', 1.5, 'outdoors on a walk'], ['sofa', 2, 'lying on a sofa or bed'], ['window', 1, 'sitting by a window'],
]

const ANIMAL_LOOKS: Record<string, readonly Option[]> = {
  dog: [
    ['small_mix', 3, 'a small mixed-breed'], ['poodle', 2, 'a toy poodle'], ['maltese', 1.5, 'a white Maltese'], ['shiba', 1.5, 'a Shiba Inu'], ['corgi', 1, 'a corgi'],
    ['retriever', 1.5, 'a golden retriever'], ['medium_mix', 2.5, 'a medium brown mixed-breed'], ['pomeranian', 1, 'a Pomeranian'],
  ],
  cat: [
    ['tabby', 3, 'a grey tabby'], ['orange', 2.5, 'an orange tabby'], ['tuxedo', 2, 'a black-and-white tuxedo cat'], ['black', 1.5, 'a black cat'],
    ['white', 1, 'a white cat'], ['calico', 1.5, 'a calico'], ['longhair', 1, 'a long-haired cat'],
  ],
}

// ─── 5. Picking a spec ───────────────────────────────────────────────────────

function categoryWeights(persona: AvatarPersona): Array<{ key: AvatarCategory; weight: number }> {
  const country = (persona.country ?? '').toUpperCase()
  const factors = FACE_SHY_COUNTRIES.has(country)
    ? CATEGORY_COUNTRY_FACTORS.shy
    : FACE_FORWARD_COUNTRIES.has(country) ? CATEGORY_COUNTRY_FACTORS.forward : {}
  const bio = persona.bio ?? ''
  return AVATAR_CATEGORIES.map(({ key, weight }) => {
    let next = weight * (factors[key] ?? 1)
    for (const hint of BIO_HINTS) {
      if (hint.category === key && hint.pattern.test(bio)) next *= hint.factor
    }
    return { key, weight: next }
  })
}

function pickCategory(persona: AvatarPersona, random: Random): AvatarCategory {
  const weights = categoryWeights(persona)
  return pick(weights.map(({ key, weight }) => [key, weight, ''] as const), random)[0] as AvatarCategory
}

function pickSubtype(category: AvatarCategory, persona: AvatarPersona, random: Random): Subtype {
  const bio = persona.bio ?? ''
  const options = AVATAR_SUBTYPES[category].map((subtype) => {
    const boosted = BIO_HINTS.some((hint) => hint.category === category && hint.subtype === subtype.key && hint.pattern.test(bio))
    return [subtype.key, subtype.weight * (boosted ? 6 : 1), ''] as const
  })
  const key = pick(options, random)[0]
  return AVATAR_SUBTYPES[category].find((subtype) => subtype.key === key) ?? AVATAR_SUBTYPES[category][0]
}

function genderOf(persona: AvatarPersona): 'female' | 'male' | null {
  return persona.gender === 'female' || persona.gender === 'male' ? persona.gender : null
}

function ageBand(age: number | null, gender: 'female' | 'male' | null = null): string {
  const their = gender === 'female' ? 'her' : gender === 'male' ? 'his' : 'their'
  if (age === null) return `in ${their} late twenties`
  if (age < 25) return `in ${their} early twenties`
  if (age < 30) return `in ${their} late twenties`
  if (age < 35) return `in ${their} early thirties`
  if (age < 45) return 'around forty'
  if (age < 60) return 'around fifty'
  return `in ${their} sixties`
}

type Picker = (axis: string, options: readonly Option[]) => string

/** Who the person is, as far as this kind of photo shows them. */
function describePerson(
  persona: AvatarPersona,
  show: { face: boolean; body: boolean; hair: boolean },
  take: Picker,
  random: Random,
  attributes: Record<string, string>,
): string {
  const gender = genderOf(persona)
  // Unknown gender: the picker still needs one table; the prompt lets the name decide.
  const table = gender ?? (random() < 0.5 ? 'female' : 'male')
  const country = (persona.country ?? '').toUpperCase()
  const people = COUNTRY_PEOPLE[country]
  const hinted = NAME_ANCESTRY_HINTS.find(([pattern]) => pattern.test(persona.name ?? ''))?.[1]
  const person = people
    ? pick(people.map(([label, ancestry, weight]) => [ancestry, weight * (ancestry === hinted ? NAME_ANCESTRY_BOOST : 1), label] as const), random)
    : (['mixed', 1, ''] as const)
  const ancestry = person[0] as AncestryKey
  const noun = gender === 'female' ? 'woman' : gender === 'male' ? 'man' : `person whose gender fits the given name "${persona.name ?? ''}"`
  const who = person[2] ? `a ${person[2]} ${noun}` : `a ${noun}${persona.countryName ? ` from ${persona.countryName}` : ''}`
  // The country look describes the country's majority, the first ancestry in its table.
  const look = people && people[0][1] === ancestry && people[0][0] === person[2] ? COUNTRY_LOOKS[country] : undefined

  const attractiveness = take('attractiveness', ATTRACTIVENESS)
  const parts: string[] = [`${who} ${ageBand(persona.age, gender)}`, attractiveness || STRIKING, take('skin', SKIN_TONES[ancestry])]
  if (show.face && look?.face) parts.push(`with ${look.face}`)
  // The face is picked before the hair: a high forehead needs hair over it.
  const striking = attributes.attractiveness === 'striking'
  const face = !show.face ? '' : striking
    ? `the overall impression of the face: ${take('impression', IMPRESSIONS[table])}; ${subtleTraits(take, random, table, ancestry === 'east_asian' || ancestry === 'southeast_asian')}; ${STRIKING_REAL_FACE}`
    : describeFace(take, random, (attributes.attractiveness ?? 'pleasant') as FaceGrade)
  if (show.hair) {
    const young = persona.age === null || persona.age < 35
    const dyed = young && random() < 0.18
    const color = take('hairColor', dyed ? DYED_HAIR : NATURAL_HAIR[ancestry])
    const trend = look?.hair?.[table]
    const length = take('hairLength', young ? HAIR_LENGTH[table].filter((option) => option[0] !== 'thinning') : HAIR_LENGTH[table])
    // Short hair and bobs are too short to tie up.
    const styleTable = table === 'male' && country === 'KR' && attributes.hairLength !== 'buzz' ? KR_MALE_HAIR_STYLE : HAIR_STYLE[table]
    const styles = ['short', 'bob', 'buzz'].includes(attributes.hairLength) ? styleTable.filter((option) => !TIED_STYLES.has(option[0])) : styleTable
    const hair = [`${length} ${color} hair, ${take('hairStyle', styles)}`]
    // The fringe and hairline change how the forehead, and so the whole face, reads.
    if (table === 'female') hair.push(take('fringe', foreheadFringe(attributes)))
    const forehead = table === 'female' ? ['none', 'curtain', 'wispy'].includes(attributes.fringe) : attributes.hairStyle !== 'fringe'
    if (show.face && forehead) hair.push(take('hairline', HAIRLINE))
    parts.push(`${hair.join(', ')}${trend && young ? ` (people of this age there: ${trend})` : ''}`)
  }
  if (show.face) {
    parts.push(
      face,
      take('skinFeature', SKIN_FEATURES),
      // A named charm point is one more feature for the model to bend; striking faces are left whole.
      striking ? '' : `what people notice about the face: ${take('charm', CHARM_POINTS)}`,
    )
    if (gender === 'male') {
      const asian = ancestry === 'east_asian' || ancestry === 'southeast_asian'
      parts.push(take('facialHair', asian ? FACIAL_HAIR_ASIAN : FACIAL_HAIR))
      // Grooming flaws plainen the face; a striking face is left whole, like its charm point.
      if (!striking) parts.push(take('grooming', MALE_GROOMING))
    }
    if (gender === 'female') {
      const makeup = take('makeup', MAKEUP)
      parts.push(look?.makeup && !BARE_MAKEUP.has(attributes.makeup) ? `${makeup} in ${look.makeup}` : makeup)
    }
    // Glasses read as plain on a striking face; keep them rare there.
    const accessories = ACCESSORIES
      .filter((option) => gender !== 'male' || option[0] !== 'hairband')
      .map((option) => (striking && option[0].endsWith('_glasses') ? ([option[0], option[1] * 0.2, option[2]] as const) : option))
    parts.push(take('accessory', accessories))
  }
  if (show.body) parts.push(take('build', BUILD[table]), take('height', HEIGHT))
  return parts.filter(Boolean).join(', ')
}

/**
 * Faces that squash or hide a man's features: on a striking face they pulled the
 * result back to plain (2026-11 sample: puffed cheeks read as an ordinary boy), so
 * striking male faces keep to smiles and calm looks.
 */
const PLAIN_MAKING_EXPRESSIONS = new Set([
  'laugh', 'small_o', 'mock_shock', 'startled', 'mid_blink', 'pout', 'puffed', 'kissy', 'tongue', 'lip_bite', 'nose_scrunch', 'sulk', 'squint_sun',
])

/** The expressions for this face: a striking man keeps the ones that show his features. */
function expressionsFor(persona: AvatarPersona, attributes: Record<string, string>): readonly Option[] {
  if (genderOf(persona) !== 'male' || attributes.attractiveness !== 'striking') return EXPRESSIONS
  return EXPRESSIONS.filter((option) => !PLAIN_MAKING_EXPRESSIONS.has(option[0]))
}

/** Face angles that only a selfie can take, and ones that need someone else holding the phone. */
const SELFIE_SUBTYPES = new Set(['high_angle', 'low_angle', 'lying_down'])
const OTHER_SHOOTER_SUBTYPES = new Set(['profile', 'look_back', 'laughing', 'head_down'])
/** Face angles where a selfie taker looks at the screen; the others look elsewhere on purpose. */
const GAZE_AT_SCREEN_SUBTYPES = new Set(['front', 'high_angle', 'low_angle', 'lying_down', 'hand_cover', 'mask', 'cap_brim', 'hair_cover', 'object_cover'])
/** Hand poses that need the hand holding the phone. */
/** Face angles that already fix how the head is held. */
const HEAD_FIXED_SUBTYPES = new Set(['profile', 'high_angle', 'low_angle', 'head_down', 'look_back', 'lying_down'])
/** Face photos whose subtype already uses the hands. */
const HANDS_BUSY_SUBTYPES = new Set(['mirror_phone', 'hand_cover', 'object_cover', 'pet_cover'])
const TWO_HAND_POSES = new Set(['arms_crossed', 'pocket', 'cheeks_cupped', 'frame_face', 'hood_strings'])

/** ", dressed the way young people in Japan often dress (…)" when the country has a known style. */
function dressNote(persona: AvatarPersona, gender: 'female' | 'male' | null): string {
  const dress = gender ? COUNTRY_LOOKS[(persona.country ?? '').toUpperCase()]?.dress?.[gender] : undefined
  return dress ? `, styled in ${dress}; the outfit is well coordinated` : '; the outfit is well coordinated'
}

/**
 * What an anime-style profile picture shows: mostly the person, sometimes a
 * pet, another animal, a thing they like or a place. Every axis below is
 * picked separately (staff, 2026-11: the pictures all looked alike), so two
 * accounts rarely share the art style, the colors, the pose or the background.
 */
// Staff (2026-11-28): a profile picture always shows a face, so a drawing is of a person.
const ANIME_SUBJECTS: readonly Option[] = [
  ['person', 12, 'person'],
  ['cat', 0, 'cat'],
  ['dog', 0, 'dog'],
  ['critter', 0, 'critter'],
  ['object', 0, 'object'],
  ['landscape', 0, 'landscape'],
]

/**
 * The drawing style: the largest lever on how alike the pictures look. Each
 * line says what the whole picture looks like, because the image model falls
 * back to one polished, detailed modern anime look whatever style is named
 * (staff, 2026-11-12: twelve drawings in twelve "styles" looked the same).
 */
const ANIME_STYLES: readonly Option[] = [
  ['soft_pastel', 1.3, 'a soft shoujo illustration: very thin delicate line art, pale pastel colors, airy and dreamy with a soft glow'],
  ['cel_modern', 1.2, 'a crisp TV-anime cel: clean bold outlines, two-tone hard shading, flat bright colors'],
  ['retro_90s', 1.6, 'a 1990s anime cel: grainy film texture, faded warm colors, sharp angular faces and big glossy eyes, like a frame from an old VHS tape'],
  ['watercolor', 1.5, 'a loose watercolor painting on rough paper: bleeding edges, washes of color, few lines, lots of white paper showing'],
  ['painted', 1, 'a gouache storybook painting: visible brush strokes, soft painted shapes, no hard outlines'],
  ['manga_ink', 1.3, 'a black-and-white manga panel: ink lines and screentone dots, only one accent color'],
  ['chibi', 1.4, 'a chibi doodle: a huge head on a tiny body, dot-like eyes, very simple rounded shapes and thick soft outlines'],
  ['flat_vector', 1.4, 'a flat vector icon: simple geometric shapes, no outlines, no shading or texture, only three to five flat colors'],
  ['lofi', 1.1, 'a lo-fi illustration: desaturated cozy colors, film grain and a soft hazy glow'],
  ['neon', 0.9, 'a synthwave neon look: a dark picture lit only by pink and cyan neon rim light'],
  ['pencil', 1.3, 'a colored-pencil drawing on paper: visible pencil strokes and paper grain, unfinished edges'],
  ['sketchy', 1.2, 'a quick rough sketch: messy loose lines and a few blocks of color that miss the lines, like a doodle in a sketchbook'],
  ['pop', 0.9, 'pop art: thick black outlines, bold flat primary colors and halftone dots'],
  ['cinematic', 0.8, 'an anime film still: dramatic light, strong shadows and a blurred background'],
  ['pixel', 1.2, 'pixel art: a low-resolution sprite with big visible square pixels and a small palette'],
  ['line_art', 1, 'clean single-color line art on a plain background: only lines, no fill or shading'],
  ['webtoon', 1.3, 'a Korean webtoon panel: clean digital lines, soft airbrushed shading, glossy hair highlights'],
  ['crayon', 0.9, 'a crayon and marker drawing with a childlike wobbly line and bright scribbled color'],
  ['clay_3d', 0.9, 'a cute 3D render like a vinyl toy or clay figure: rounded shapes, soft studio light, no line art'],
  ['risograph', 0.9, 'a risograph print: two or three ink colors, grainy texture and slightly misaligned color layers'],
  ['paper_cut', 0.7, 'a paper cut-out collage: layered colored paper shapes with small drop shadows'],
  ['thick_paint', 0.8, 'a thick oil-paint look: chunky impasto brush strokes and bold color blocks, no lines'],
  ['sparkle', 0.6, 'a sparkly idol-poster look: glitter, star highlights and a light bloom'],
]

/** Styles drawn on a simple background, so the picture does not turn into a detailed anime scene. */
const ANIME_SIMPLE_STYLES = new Set(['chibi', 'flat_vector', 'pop', 'pixel', 'line_art', 'crayon', 'clay_3d', 'risograph', 'paper_cut', 'manga_ink', 'sketchy'])

const ANIME_SIMPLE_BACKGROUNDS: readonly Option[] = [
  ['plain_color', 3, 'a plain solid color background'], ['gradient', 1.5, 'a soft two-color gradient'], ['geometry', 1.5, 'a few big flat shapes in two colors'],
  ['wallpaper', 1.2, 'a simple repeating pattern of small shapes'], ['circle', 1.5, 'a single big colored circle behind the subject'], ['white', 1.2, 'a plain white background'],
  ['stripes', 0.8, 'broad diagonal stripes'], ['dots', 0.8, 'big polka dots'],
]

const ANIME_PALETTES: readonly Option[] = [
  ['pastel_pink_blue', 2, 'pastel pink and baby blue'], ['earth', 2, 'warm earth tones: beige, brown and olive'], ['night_blue', 2, 'deep night blues with one warm yellow light'],
  ['mint_cream', 1.5, 'mint green and cream'], ['mono_accent', 1.5, 'near-monochrome with a single bright accent color'], ['vivid', 2, 'vivid saturated primary colors'],
  ['teal_orange', 1.5, 'teal and orange'], ['lavender_peach', 1.5, 'lavender and peach'], ['black_white_red', 0.8, 'black, white and red'],
  ['sage', 1.5, 'muted sage green and dusty tones'], ['sky', 1.8, 'clear sky blue and white'], ['sunny', 1.2, 'sunny yellow and fresh green'], ['berry', 1, 'berry purple and rose'],
]

const ANIME_BACKGROUNDS: readonly Option[] = [
  ['plain_color', 2.5, 'a plain solid color background'], ['gradient', 2, 'a soft color gradient background'], ['bokeh', 1.5, 'soft bokeh lights'],
  ['classroom_window', 0.8, 'a bright window with curtains moving in the wind'], ['cafe', 1.5, 'a cozy cafe interior with a shelf and plants'],
  ['bedroom_night', 1.5, 'a bedroom at night with fairy lights and a desk lamp'], ['rainy_street', 1.2, 'a rainy city street at night with reflections'],
  ['cherry_blossom', 1.2, 'a park with falling petals'], ['clouds', 1.8, 'a wide blue sky with big clouds'], ['rain_window', 1.2, 'a rain-streaked window with blurred lights'],
  ['stars', 1.2, 'a starry night sky'], ['seaside', 1.2, 'a seaside promenade in the middle of the day'], ['rooftop', 1.2, 'a rooftop with a wire fence and city buildings far below'],
  ['train', 1, 'a quiet train platform'], ['forest', 1.1, 'a forest with light shafts through the leaves'], ['street_shops', 1.2, 'a shopping street with small signs and lanterns'],
  ['wallpaper', 1.2, 'a patterned wallpaper of small shapes'], ['geometry', 1.2, 'big flat geometric shapes in two or three colors'], ['snow', 0.8, 'a snowy street with soft flakes'],
  ['autumn', 1, 'a path covered in autumn leaves'], ['library', 0.8, 'tall bookshelves in a quiet library'], ['convenience', 0.8, 'a convenience store glowing in the night'],
  ['field', 1, 'a green field with wind in the grass'], ['balcony', 1.2, 'a balcony with potted plants and laundry'], ['dawn', 0.8, 'a pale morning sky just after dawn'],
  ['sunset', 0.4, 'a warm evening sky'], ['festival', 0.8, 'a summer festival with paper lanterns'], ['kitchen', 0.8, 'a small kitchen with morning light'],
]

const ANIME_FRAMINGS: readonly Option[] = [
  ['front', 1.8, 'head and shoulders, facing the viewer'], ['three_quarter', 1.8, 'a three-quarter view from the chest up'], ['profile', 1.2, 'a side profile'],
  ['over_shoulder', 1.2, 'looking back over the shoulder'], ['closeup', 1.5, 'an extreme close-up of the face and eyes'], ['hand_face', 1, 'one hand near the face, the face half covered by the hand or hair'],
  ['tilt', 1.5, 'the head tilted, a casual upper-body shot'], ['from_above', 1.2, 'seen from slightly above, looking up at the viewer'], ['from_below', 0.8, 'seen from slightly below against the sky'],
  ['sitting_small', 0.6, 'sitting somewhere, small in a wide frame'], ['desk', 1, 'resting the head on folded arms on a desk'], ['walking', 1.2, 'caught mid-stride, the hair and clothes moving'],
  ['back', 0.3, 'seen from behind, looking out at the background'], ['lying', 0.7, 'lying down, seen from above'],
  ['full_body', 1.3, 'the whole body from head to feet, standing in a relaxed pose'], ['cropped', 1, 'cropped tight so the top of the head is cut off by the frame'],
  ['squat', 0.8, 'crouching down, the whole figure in frame'], ['far_tilt', 0.8, 'a dutch-angle shot, the camera tilted'],
]

const ANIME_ACTIONS: readonly Option[] = [
  ['none', 5, ''], ['drink', 2, 'holding a drink'], ['headphones', 2, 'wearing big headphones'], ['ice_cream', 1, 'eating an ice cream'], ['book', 1.2, 'holding a book'],
  ['umbrella', 1.2, 'holding an umbrella'], ['peace', 1.2, 'making a peace sign'], ['wave', 1.2, 'waving'], ['camera', 1, 'holding a camera'], ['sleepy', 1, 'half asleep, yawning'],
  ['scarf', 1, 'a scarf blowing in the wind'], ['guitar', 0.7, 'playing a guitar'], ['pet', 0.9, 'with a small pet on the shoulder'], ['phone', 1, 'looking at a phone'],
  ['bike', 0.8, 'with a bicycle'], ['snack', 1, 'munching a snack'], ['stretch', 0.8, 'stretching the arms up'], ['laptop', 0.8, 'typing on a laptop'], ['balloon', 0.5, 'holding a balloon'],
]

/** Anime hair is not limited to natural colors. */
const ANIME_HAIR_COLORS: readonly Option[] = [
  ['black', 4, 'black'], ['dark_brown', 3, 'dark brown'], ['brown', 2, 'brown'], ['blonde', 1.5, 'blonde'], ['silver', 1.2, 'silver-white'], ['pink', 1.2, 'pastel pink'],
  ['blue', 1.2, 'blue'], ['navy', 1.5, 'dark navy'], ['lavender', 1, 'lavender'], ['mint', 0.8, 'mint green'], ['red', 1, 'deep red'], ['orange', 0.8, 'ginger orange'],
  ['two_tone', 1, 'two-tone, dark at the roots and bright at the tips'], ['teal', 0.8, 'teal'],
]

const ANIME_EYES: readonly Option[] = [
  ['brown', 3, 'brown'], ['amber', 1.5, 'amber'], ['blue', 2, 'blue'], ['green', 1.5, 'green'], ['violet', 1.2, 'violet'], ['red', 0.8, 'ruby red'],
  ['gold', 1, 'golden'], ['teal', 1, 'teal'], ['gray', 1, 'gray'], ['pink', 0.6, 'pink'],
]

const ANIME_OUTFITS: Record<'female' | 'male', readonly Option[]> = {
  female: [
    ['hoodie', 3, 'a hoodie'], ['sweater', 3, 'an oversized sweater'], ['denim', 2, 'a denim jacket'], ['trench', 1.5, 'a trench coat'], ['yukata', 0.8, 'a yukata'],
    ['sundress', 2, 'a sundress'], ['cardigan', 2, 'a cardigan over a blouse'], ['tank', 1.2, 'a tank top'], ['turtleneck', 1.5, 'a turtleneck'], ['raincoat', 1, 'a yellow raincoat'],
    ['apron', 1, 'a cafe apron'], ['varsity', 1, 'a varsity jacket'], ['knit_vest', 1.5, 'a knit vest over a shirt'], ['pajamas', 1, 'cozy pajamas'], ['scarf_coat', 1.5, 'a long coat and a scarf'],
    ['sport', 1, 'a track jacket'], ['overalls', 1, 'overalls over a striped top'],
  ],
  male: [
    ['hoodie', 3, 'a hoodie'], ['sweater', 2.5, 'a knit sweater'], ['denim', 2, 'a denim jacket'], ['trench', 1.5, 'a long coat'], ['yukata', 0.8, 'a yukata'],
    ['shirt', 2.5, 'an open-collar shirt with the sleeves rolled up'], ['tee', 2.5, 'a plain T-shirt'], ['bomber', 1.8, 'a bomber jacket'], ['turtleneck', 1.4, 'a turtleneck'],
    ['raincoat', 1, 'a yellow raincoat'], ['apron', 1, 'a cafe apron'], ['varsity', 1.2, 'a varsity jacket'], ['pajamas', 1, 'cozy pajamas'], ['scarf_coat', 1.4, 'a coat and a scarf'],
    ['sport', 1.2, 'a track jacket'], ['suit', 0.8, 'a loosened tie and a work shirt'], ['windbreaker', 1.2, 'a windbreaker'],
  ],
}

const ANIME_CAT_COATS: readonly Option[] = [
  ['orange', 2, 'an orange tabby cat'], ['black', 2, 'a black cat with bright eyes'], ['white', 1.5, 'a white cat with blue eyes'], ['calico', 1.5, 'a calico cat'], ['gray', 1.5, 'a gray tabby cat'],
  ['tuxedo', 1.5, 'a tuxedo cat'], ['cream_long', 1, 'a fluffy cream long-haired cat'], ['siamese', 1, 'a cream cat with dark points'], ['scottish', 1, 'a round-faced gray cat with folded ears'],
]

const ANIME_CAT_POSES: readonly Option[] = [
  ['sleep', 2, 'sleeping curled up'], ['stare', 2, 'sitting upright and staring at the viewer'], ['peek', 1.5, 'peeking out from behind a corner'], ['yawn', 1.2, 'yawning widely'],
  ['stretch', 1.2, 'stretching'], ['loaf', 1.5, 'loafing on a windowsill'], ['cup', 1, 'with its paws on a cup'], ['scarf', 1, 'wearing a tiny scarf'], ['butterfly', 1, 'watching a butterfly'],
  ['box', 1.2, 'sitting in a cardboard box'], ['pot', 0.8, 'sitting in a flower pot'], ['look_back', 1.2, 'looking back over its shoulder, tail curled'],
]

const ANIME_DOG_COATS: readonly Option[] = [
  ['shiba', 2, 'a shiba inu'], ['corgi', 2, 'a corgi'], ['golden', 1.5, 'a golden retriever'], ['pomeranian', 1.2, 'a fluffy pomeranian'], ['lab', 1.2, 'a black labrador'],
  ['husky', 1, 'a husky'], ['pug', 1, 'a pug'], ['spitz', 1, 'a white spitz'], ['mutt', 1.5, 'a scruffy brown mixed-breed dog'], ['dachshund', 1, 'a dachshund'], ['poodle', 0.8, 'a curly poodle'],
]

const ANIME_DOG_POSES: readonly Option[] = [
  ['smile', 2, 'smiling with its tongue out'], ['tilt', 2, 'tilting its head'], ['bandana', 1.2, 'wearing a bandana'], ['run', 1.2, 'running through a field'], ['sleep', 1, 'dozing'],
  ['ball', 1.2, 'with a ball in its mouth'], ['raincoat', 1, 'in a tiny raincoat'], ['window', 1.2, 'looking out of a window'], ['ears', 1, 'with its ears flapping in the wind'], ['sit', 1.5, 'sitting politely'],
]

const ANIME_CRITTERS: readonly Option[] = [
  ['rabbit', 1.5, 'a round white rabbit nibbling a leaf'], ['fox', 1.5, 'a small fox sitting in tall grass'], ['hamster', 1.2, 'a hamster stuffing its cheeks'], ['bird', 1.2, 'a small bird on a branch'],
  ['penguin', 1.2, 'a penguin waddling'], ['frog', 1, 'a frog on a lily pad in the rain'], ['bear', 1, 'a bear cub with a honey pot'], ['capybara', 1.2, 'a capybara relaxing in a hot spring'],
  ['deer', 0.8, 'a young deer in a clearing'], ['hedgehog', 1, 'a hedgehog curled up'], ['red_panda', 1, 'a red panda on a branch'], ['otter', 1, 'an otter holding a pebble'],
  ['owl', 0.8, 'a fluffy owl'], ['duck', 1, 'a duckling in a puddle'], ['sheep', 0.8, 'a fluffy sheep'], ['seal', 0.8, 'a seal pup on the ice'], ['jellyfish', 0.5, 'a glowing jellyfish'],
]

const ANIME_OBJECTS: readonly Option[] = [
  ['iced_coffee', 1.5, 'an iced coffee with condensation'], ['bubble_tea', 1.5, 'a bubble tea'], ['shortcake', 1, 'a strawberry shortcake'], ['ramen', 1, 'a steaming bowl of ramen'],
  ['succulent', 1.2, 'a small succulent in a pot'], ['film_camera', 1.2, 'a vintage film camera'], ['headphones', 1.2, 'a pair of headphones'], ['controller', 1, 'a game controller'],
  ['paper_plane', 0.8, 'a paper airplane in the air'], ['books', 1, 'a stack of books with a mug'], ['umbrella', 1, 'an umbrella in the rain'], ['bicycle', 1, 'a bicycle leaning on a wall'],
  ['sneakers', 1, 'a pair of sneakers'], ['guitar', 0.8, 'an acoustic guitar'], ['skateboard', 0.7, 'a skateboard'], ['cassette', 0.8, 'a retro cassette player'], ['ice_cream', 1, 'an ice cream cone'],
  ['bento', 1, 'a bento box'], ['tea_set', 0.8, 'a tea set'], ['cactus', 0.8, 'a cactus'], ['desk_lamp', 0.8, 'a desk lamp glowing in a dark room'], ['polaroids', 0.8, 'a few polaroid photos'],
  ['snow_globe', 0.6, 'a snow globe'], ['moon', 0.8, 'a crescent moon and stars'], ['keyboard', 0.7, 'a mechanical keyboard'], ['sunflower', 0.9, 'a sunflower'], ['bonsai', 0.5, 'a bonsai tree'],
  ['pixel_heart', 0.5, 'a pixel-art heart'], ['balloons', 0.6, 'a bunch of balloons'], ['lantern', 0.6, 'a paper lantern'], ['notebook', 0.8, 'an open notebook with a pen'],
]

const ANIME_SCENES: readonly Option[] = [
  ['platform', 1.2, 'a quiet train platform with a vending machine'], ['night_city', 1.5, 'a city skyline at night with lit windows'], ['sea', 1.2, 'a calm sea under a huge sky'],
  ['street_rain', 1.2, 'a narrow alley in the rain with a glowing sign'], ['mountain', 1, 'a mountain lake with mist'], ['cafe', 1, 'an empty cafe with the chairs turned toward the window'],
  ['crossing', 1, 'a street crossing with an old streetlight'], ['field', 1, 'a wide green field with a single tree'], ['space', 0.8, 'a night sky full of stars over a campsite'],
  ['snow', 0.8, 'a snowy village with warm lit windows'], ['school_roof', 0.8, 'a rooftop with a water tank and a clear sky'], ['bridge', 0.8, 'a river bridge with city lights'],
  ['bookshop', 0.8, 'a small bookshop at night'], ['greenhouse', 0.7, 'a sunlit greenhouse'], ['shrine', 0.7, 'a quiet shrine path with stone lanterns'], ['bus_stop', 0.8, 'a lone bus stop in the rain'],
]

/** One art style line for an anime picture, for drawings other than the profile picture. */
export function pickAnimeStyle(random: Random): string {
  return pick(ANIME_STYLES, random)[2]
}

/** Pictures made in an app, not photographed: the phone-photo lines would turn them into photos. */
const DIGITAL_SUBTYPES = new Set(['anime_icon', 'sticker_char', 'lettering', 'emoji_plain', 'solid_color'])
/** Pictures whose subject is a few words. */
// Handwriting photos were dropped: drawn writing breaks up and looks fake (staff, 2026-10).
const LETTER_SUBTYPES = new Set(['sticker_char', 'lettering'])

const DIGITAL_RULES = [
  'Square 1:1 image: a flat digital picture as saved from a drawing app, not a photo.',
  'An original design: no existing character from any anime, game, manga or brand, and not a real or famous person. Any person drawn is an adult.',
  'No text, captions, watermarks, logos, signatures, borders or frames.',
].join(' ')

/** 증명사진: how the photo came to be (a studio file, or the printed one photographed). */
const ID_PHOTO_SOURCES: readonly Option[] = [
  ['studio_file', 6, 'the digital file from a neighborhood photo studio: shot straight on against a plain seamless background, even soft studio light from the front, sharp focus'],
  ['studio_profile', 3, 'a slightly more relaxed studio profile shot of the kind people get for a resume or a job application: straight on, plain backdrop, soft even light, shoulders a little turned'],
  ['phone_of_print', 1.5, 'a phone photo of a small printed ID photo lying on a desk, the print filling most of the frame, a bit of the desk around it, faint reflections on the glossy paper'],
]
const ID_PHOTO_BACKDROPS: readonly Option[] = [
  ['white', 3, 'a white backdrop'], ['light_gray', 2, 'a light gray backdrop'], ['pale_blue', 2, 'a pale blue backdrop'],
  ['ivory', 1, 'an ivory backdrop'], ['soft_gradient', 1, 'a soft gray gradient backdrop'],
]
const ID_PHOTO_EXPRESSIONS: readonly Option[] = [
  ['neutral', 3, 'a calm, neutral face with the mouth closed'], ['slight_smile', 3, 'a slight closed-lip smile'],
  ['polite_smile', 2, 'a polite smile just showing the upper teeth'],
]
const ID_PHOTO_OUTFITS: readonly Option[] = [
  ['shirt', 3, 'a plain collared shirt'], ['blouse_knit', 2, 'a plain knit or blouse in a muted color'],
  ['jacket', 2, 'a dark jacket over a plain top'], ['tee', 1, 'a plain crew-neck top'],
]

const RULES = [
  'It must look like a real, unedited photo from an ordinary person\'s phone gallery.',
  'Square 1:1 image. No text, captions, watermarks, logos, brand names, borders or frames anywhere in the image.',
  'Any person shown is an adult, fully and ordinarily dressed. Not a real, identifiable or famous person, and no existing character.',
].join(' ')

/**
 * Picks one photo spec for the persona. `random` decides everything that is
 * not fixed by the account (gender, age, country and city are), so a new
 * `random` gives the same account a different photo.
 */
/**
 * The whole look of the account's person (face, hair and build), for photos
 * of them other than the profile picture. Pass a random seeded per account so
 * every photo describes the same person.
 */
export function describeAccountLook(persona: AvatarPersona, random: Random): string {
  const attributes: Record<string, string> = {}
  const take: Picker = (axis, options) => {
    const option = pick(options, random)
    attributes[axis] = option[0]
    return option[2]
  }
  return describePerson(persona, { face: true, body: true, hair: true }, take, random, attributes)
}

/** The account's face and build without hair, for a reference photo whose hair stays as it is. */
export function describeAccountFace(persona: AvatarPersona, random: Random): string {
  const attributes: Record<string, string> = {}
  const take: Picker = (axis, options) => {
    const option = pick(options, random)
    attributes[axis] = option[0]
    return option[2]
  }
  return describePerson(persona, { face: true, body: true, hair: false }, take, random, attributes)
}

export function pickAvatarSpec(persona: AvatarPersona, random: Random = Math.random): AvatarSpec {
  const category = pickCategory(persona, random)
  const subtype = pickSubtype(category, persona, random)
  const attributes: Record<string, string> = {}
  const take: Picker = (axis, options) => {
    const option = pick(options, random)
    attributes[axis] = option[0]
    return option[2]
  }
  const place = [persona.city, persona.countryName].filter(Boolean).join(', ') || 'their home city'
  const gender = genderOf(persona)
  let env: ShotEnv = 'any'
  let mirrorShot = false
  /** Picks a place and remembers whether it is indoors, so the light matches it. */
  const takeLocation = (kind: 'indoor' | 'outdoor' | 'mirror') => {
    env = kind === 'outdoor' ? 'outdoor' : 'indoor'
    mirrorShot = kind === 'mirror'
    return take('location', LOCATIONS[kind])
  }
  const shot = () => [
    // Front-camera distortion only comes from a selfie.
    take('quality', mirrorShot || (attributes.shooter && attributes.shooter !== 'selfie') ? QUALITIES.filter((option) => option[0] !== 'front_cam') : QUALITIES),
    take('lighting', lightingFor(env)),
    take('filter', FILTERS),
    take('flaw', flawsFor(mirrorShot)),
  ].filter(Boolean).join('; ')
  const idPhoto = category === 'face' && subtype.key === 'id_photo'
  const lines: string[] = [category === 'other' && DIGITAL_SUBTYPES.has(subtype.key)
    ? 'A picture that someone uses as their social media profile picture.'
    : idPhoto
    ? 'An ID-style photo (the kind taken for a resume or a document) that someone uses as their social media profile picture.'
    : 'A casual photo that someone uses as their social media profile picture.']

  if (idPhoto) {
    // Its own shot: no phone, shooter or location; the studio decides the frame and the light.
    lines.push(`Subject: ${describePerson(persona, { face: true, body: false, hair: true }, take, random, attributes)}, hair neatly done.`)
    lines.push(`Framing: head and shoulders, centered, facing the camera; ${take('idSource', ID_PHOTO_SOURCES)}; ${take('backdrop', ID_PHOTO_BACKDROPS)}.`)
    lines.push(`Expression and pose: ${take('expression', ID_PHOTO_EXPRESSIONS)}, ${take('headPose', [['straight', 1, 'head upright and straight']])}, eyes looking into the lens.`)
    lines.push(`Wearing ${take('outfit', ID_PHOTO_OUTFITS)}.`)
    lines.push('Real studio photo: real skin texture under a light, ordinary studio retouch (not airbrushed or smoothed over), natural colors, no props, nothing else in the frame.')
    lines.push('Square 1:1 image. No text, captions, watermarks, logos, brand names, borders or frames anywhere in the image.')
    lines.push('Any person shown is an adult, fully and ordinarily dressed. Not a real, identifiable or famous person, and no existing character.')
  } else if (category === 'face' || category === 'partial') {
    const mirror = subtype.key === 'mirror_phone'
    // Some angles only a selfie can take, some only someone else can; the rest take either.
    const shooters = SELFIE_SUBTYPES.has(subtype.key)
      ? SHOOTERS.filter((option) => option[0] === 'selfie')
      : OTHER_SHOOTER_SUBTYPES.has(subtype.key) ? SHOOTERS.filter((option) => option[0] !== 'selfie') : SHOOTERS
    const shooter = mirror ? 'a mirror selfie' : take('shooter', shooters)
    const selfie = attributes.shooter === 'selfie'
    // An arm's length does not reach a full-body shot.
    // A covered or cropped face needs the face big enough to see what covers it.
    const distances = DISTANCES.filter((option) => !(selfie && BEYOND_ARM.has(option[0])) && !(category === 'partial' && option[0] === 'far'))
    const distance = take('distance', distances)
    lines.push(`Subject: ${describePerson(persona, { face: true, body: false, hair: true }, take, random, attributes)}.`)
    lines.push(`Framing: ${subtype.text}; ${selfie ? (SELFIE_SUBTYPES.has(subtype.key) ? 'a front-camera selfie with the arm stretched out' : 'a front-camera selfie, the phone held up in front at about eye level with the arm stretched out') : shooter}; ${distance}; ${take('composition', COMPOSITIONS)}.`)
    // Covering the face with a hand, an object or a pet already uses the free hand.
    const handsBusy = HANDS_BUSY_SUBTYPES.has(subtype.key)
    const handPoses = handsBusy ? HAND_POSES.filter((option) => option[0] === 'none') : selfie ? HAND_POSES.filter((option) => !TWO_HAND_POSES.has(option[0])) : HAND_POSES
    // A body pose only shows when the frame reaches below the waist.
    const bodyPose = BODY_DISTANCES.has(attributes.distance) ? take('bodyPose', FRAMED_BODY_POSES) : ''
    // Some angles already fix the head, and "caught laughing" fixes the expression.
    const headPose = HEAD_FIXED_SUBTYPES.has(subtype.key) ? '' : take('headPose', HEAD_POSES)
    const expression = subtype.key === 'laughing' ? '' : take('expression', expressionsFor(persona, attributes))
    lines.push(`Expression and pose: ${[expression, headPose, take('handPose', handPoses), bodyPose].filter(Boolean).join(', ') || 'natural'}.`)
    // Selfie takers look at their own face on the screen, which sits just below the lens.
    if (selfie && GAZE_AT_SCREEN_SUBTYPES.has(subtype.key)) lines.push('Gaze: looking at their own face on the phone screen just below the lens, so the face is toward the camera and the eyes look almost straight into it, only a tiny bit lower; the eyes are on the phone, not looking away, sideways or down.')
    lines.push(`Wearing ${take('outfit', outfitsFor(OUTFITS.everyday, gender, persona))}${dressNote(persona, gender)}.`)
    // Lying down happens on a bed or sofa at home.
    const setting = subtype.key === 'lying_down'
      ? (env = 'indoor', take('location', LOCATIONS.indoor.filter((option) => ['bedroom', 'living_room'].includes(option[0]))))
      : takeLocation(mirror ? 'mirror' : random() < 0.55 ? 'indoor' : 'outdoor')
    lines.push(`Setting: ${setting}, consistent with ${place}.`)
    if (mirror) lines.push(`Mirror framing: ${take('mirrorFraming', MIRROR_FRAMINGS)}.`)
  } else if (category === 'back') {
    lines.push(`Subject: ${describePerson(persona, { face: false, body: true, hair: true }, take, random, attributes)}. The face is not visible at all.`)
    // The subtype already fixes what the body does unless the person is just standing somewhere.
    const posture = BACK_STANDING_SUBTYPES.has(subtype.key) ? `; ${take('posture', BACK_POSTURES)}` : ''
    lines.push(`Framing: ${subtype.text}${posture}; taken by a friend from behind.`)
    lines.push(`Wearing ${take('outfit', outfitsFor(OUTFITS.everyday, gender, persona))}${dressNote(persona, gender)}.`)
    lines.push(`Setting: consistent with ${subtype.key === 'travel_landmark' ? 'a trip abroad' : place}.`)
    env = ['window_gaze', 'concert'].includes(subtype.key) ? 'indoor' : 'outdoor'
  } else if (category === 'body') {
    const sport = ['gym_mirror', 'after_run', 'yoga', 'hiking', 'sports_kit', 'beach_rashguard'].includes(subtype.key)
    const mirror = ['mirror_neck_down', 'mirror_phone_up'].includes(subtype.key)
    lines.push(`Subject: ${describePerson(persona, { face: false, body: true, hair: false }, take, random, attributes)}. The face is not visible: it is out of frame, turned away or hidden.`)
    lines.push(`Framing: ${subtype.text}; ${take('posture', POSTURE)}.`)
    if (subtype.key !== 'silhouette' && subtype.key !== 'shadow') lines.push(`Wearing ${take('outfit', outfitsFor(sport ? OUTFITS.sport : OUTFITS.fitted, gender, persona))}. The photo shows the outfit and the person's build in a natural, non-suggestive way.`)
    if (mirror) lines.push(`Setting: ${takeLocation('mirror')}.`)
    else if (['elevator_mirror', 'fitting_room', 'gym_mirror'].includes(subtype.key)) {
      env = 'indoor'
      mirrorShot = true
    } else if (subtype.key === 'yoga') env = 'indoor'
    else if (sport || subtype.key === 'silhouette' || subtype.key === 'shadow') env = 'outdoor'
    else lines.push(`Setting: ${takeLocation(random() < 0.4 ? 'indoor' : 'outdoor')}, consistent with ${place}.`)
  } else if (category === 'group') {
    const hidden = subtype.key === 'friends_back'
    lines.push(`Account owner: ${describePerson(persona, { face: !hidden, body: false, hair: true }, take, random, attributes)}.`)
    lines.push(`Framing: ${subtype.text}. The others are ordinary adults of a similar age and background, each looking different from the account owner.`)
    if (!hidden) lines.push(`Expression: ${take('expression', expressionsFor(persona, attributes))}.`)
    lines.push(`Wearing ${take('outfit', outfitsFor(OUTFITS.everyday, gender, persona))}${dressNote(persona, gender)}.`)
    lines.push(`Setting: consistent with ${subtype.key === 'trip_group' ? 'a trip' : place}.`)
    env = subtype.key === 'table_group' ? 'indoor' : ['trip_group', 'friends_back', 'team'].includes(subtype.key) ? 'outdoor' : 'any'
  } else if (category === 'part') {
    lines.push(`Subject: ${subtype.text}, belonging to a ${gender === 'female' ? 'woman' : gender === 'male' ? 'man' : 'person'} ${ageBand(persona.age, gender)}. Only this part of the body is in the frame.`)
    lines.push(`Setting: an everyday place consistent with ${place}.`)
  } else if (category === 'object') {
    lines.push(`Subject: ${subtype.text}. No people in the frame except possibly a hand.`)
    lines.push(`Setting: an everyday place consistent with ${place} (${persona.countryName ?? 'the persona\'s country'}).`)
  } else if (category === 'animal') {
    const looks = ANIMAL_LOOKS[subtype.key]
    lines.push(`Subject: ${looks ? take('animalLook', looks) : subtype.text}${looks ? ` (${subtype.text})` : ''}; ${take('animalShot', ANIMAL_SHOTS)}.`)
    lines.push('Setting: an ordinary home or neighborhood. No human face in the frame.')
  } else if (category === 'scenery') {
    lines.push(`Subject: ${subtype.text}, as seen in or near ${place}. No people as the subject.`)
    env = 'outdoor'
  } else {
    lines.push(`Subject: ${subtype.text.replace('{country}', persona.countryName ?? 'the persona\'s country')}. No photographic person in the image.`)
    if (subtype.key === 'anime_icon') {
      take('animeSubject', ANIME_SUBJECTS)
      const subject = attributes.animeSubject
      lines.push(`Art style: ${take('animeStyle', ANIME_STYLES)}. Colors: ${take('animePalette', ANIME_PALETTES)}.`)
      lines.push('The art style decides how the whole picture looks: follow it strictly even when it is unusual, and do not fall back to a typical polished, detailed anime illustration.')
      if (subject === 'person') {
        const table = gender ?? (random() < 0.5 ? 'female' : 'male')
        const color = take('animeHairColor', ANIME_HAIR_COLORS)
        const length = take('hairLength', HAIR_LENGTH[table])
        // Drawn hair is not dyed over its roots; short hair cannot be tied up.
        const styles = HAIR_STYLE[table].filter((option) => option[0] !== 'roots' && !(['short', 'bob', 'buzz'].includes(attributes.hairLength) && TIED_STYLES.has(option[0])))
        const hair = `${length} ${color} hair, ${take('hairStyle', styles)}`
        const doing = take('animeAction', ANIME_ACTIONS)
        lines.push(`It shows an original character, drawn like a profile icon: a ${gender === 'female' ? 'young woman' : gender === 'male' ? 'young man' : 'young adult'} ${ageBand(persona.age, gender)}, matching the account.`)
        lines.push(`Framing: ${take('animeFraming', ANIME_FRAMINGS)}. Look: ${hair}; ${take('animeEyes', ANIME_EYES)} eyes; ${take('expression', EXPRESSIONS)}; wearing ${take('animeOutfit', ANIME_OUTFITS[table])}${doing ? `; ${doing}` : ''}.`)
        const accessory = take('accessory', ACCESSORIES)
        if (accessory) lines.push(`Accessory: ${accessory}.`)
      } else if (subject === 'cat') {
        lines.push(`It shows ${take('animeCat', ANIME_CAT_COATS)}, ${take('animeCatPose', ANIME_CAT_POSES)}, drawn cute and expressive and filling the square like a profile icon.`)
      } else if (subject === 'dog') {
        lines.push(`It shows ${take('animeDog', ANIME_DOG_COATS)}, ${take('animeDogPose', ANIME_DOG_POSES)}, drawn cute and expressive and filling the square like a profile icon.`)
      } else if (subject === 'critter') {
        lines.push(`It shows ${take('animeCritter', ANIME_CRITTERS)}, drawn cute and expressive and filling the square like a profile icon.`)
      } else if (subject === 'object') {
        lines.push(`It shows ${take('animeObject', ANIME_OBJECTS)}, drawn with care and filling the square like a profile icon. No people.`)
      } else {
        lines.push(`It shows a scene with no people: ${take('animeScene', ANIME_SCENES)}, framed like a profile icon.`)
      }
      if (subject !== 'landscape') lines.push(`Background: ${take('animeBackground', ANIME_SIMPLE_STYLES.has(attributes.animeStyle) ? ANIME_SIMPLE_BACKGROUNDS : ANIME_BACKGROUNDS)}.`)
    }
    if (LETTER_SUBTYPES.has(subtype.key)) lines.push('The words are the subject: spelled correctly, something a young person there would really write, and nothing else is written anywhere.')
  }

  if (idPhoto) {
    // Already complete: phone-photo realism would fight the studio look.
  } else if (category === 'other' && DIGITAL_SUBTYPES.has(subtype.key)) {
    lines.push(LETTER_SUBTYPES.has(subtype.key) ? DIGITAL_RULES.replace('No text, captions,', 'No other text, captions,') : DIGITAL_RULES)
  } else {
    if (category !== 'other') lines.push(`Camera and light: ${shot()}.`)
    lines.push(phonePhotoRealism(random, { people: ['face', 'partial', 'back', 'body', 'group'].includes(category), faces: ['face', 'partial', 'group'].includes(category), environment: env, scene: lines.join(' ') }))
    lines.push(LETTER_SUBTYPES.has(subtype.key) ? RULES.replace('No text, captions,', 'No other text, captions,') : RULES)
  }

  const categoryKo = AVATAR_CATEGORIES.find((entry) => entry.key === category)?.ko ?? category
  return {
    version: AVATAR_SPEC_VERSION,
    category,
    subtype: subtype.key,
    labelKo: `${categoryKo} · ${subtype.ko}`,
    attributes,
    prompt: lines.join('\n'),
  }
}

/** A small seeded PRNG (mulberry32), so one account + attempt always picks the same spec. */
export function seededRandom(seed: string): Random {
  let state = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    state ^= seed.charCodeAt(index)
    state = Math.imul(state, 16777619)
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
