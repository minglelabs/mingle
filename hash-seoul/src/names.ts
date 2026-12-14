// The name a newcomer starts with: a mood and an animal of the Korean peninsula
// ("스윗한 호랑이", "Sweet Tiger"), in place of "여행자120". Korean for Korean, English for everybody else.
// The animals live or lived on the peninsula and in its seas: wild ones, and the breeds raised here.

import { NAME_MAX } from '../shared/protocol.ts';

/** [Korean, English] */
export const NAME_MOODS: Array<[string, string]> = [
  ['화난', 'Angry'], ['스윗한', 'Sweet'], ['졸린', 'Sleepy'], ['신난', 'Excited'], ['수줍은', 'Shy'], ['용감한', 'Brave'], ['느긋한', 'Chill'], ['씩씩한', 'Plucky'], ['엉뚱한', 'Quirky'], ['다정한', 'Kind'],
  ['배고픈', 'Hungry'], ['행복한', 'Happy'], ['조용한', 'Quiet'], ['수다쟁이', 'Chatty'], ['똑똑한', 'Smart'], ['귀여운', 'Cute'], ['멋진', 'Cool'], ['든든한', 'Sturdy'], ['장난꾸러기', 'Playful'], ['호기심 많은', 'Curious'],
  ['차분한', 'Calm'], ['반짝이는', 'Sparkly'], ['포근한', 'Cozy'], ['날쌘', 'Swift'], ['느린', 'Slow'], ['당당한', 'Proud'], ['겸손한', 'Humble'], ['깜찍한', 'Dainty'], ['우아한', 'Elegant'], ['명랑한', 'Cheery'],
  ['시크한', 'Chic'], ['엉성한', 'Clumsy'], ['꼼꼼한', 'Careful'], ['솔직한', 'Honest'], ['재빠른', 'Nimble'], ['든든한 형', 'Big Bro'], ['작은', 'Tiny'], ['커다란', 'Giant'], ['동글동글', 'Round'], ['말랑한', 'Squishy'],
  ['따뜻한', 'Warm'], ['시원한', 'Breezy'], ['달콤한', 'Sugary'], ['매콤한', 'Spicy'], ['짭짤한', 'Salty'], ['고소한', 'Nutty'], ['상큼한', 'Zesty'], ['든든히 먹은', 'Well-fed'], ['춤추는', 'Dancing'], ['노래하는', 'Singing'],
  ['산책하는', 'Strolling'], ['낮잠 자는', 'Napping'], ['웃는', 'Smiling'], ['윙크하는', 'Winking'], ['하품하는', 'Yawning'], ['꿈꾸는', 'Dreamy'], ['길 잃은', 'Lost'], ['방랑하는', 'Wandering'], ['모험하는', 'Roaming'], ['여행하는', 'Touring'],
  ['새침한', 'Prim'], ['능청스러운', 'Sly'], ['의젓한', 'Poised'], ['늠름한', 'Gallant'], ['순한', 'Gentle'], ['사나운', 'Fierce'], ['겁 없는', 'Fearless'], ['겁 많은', 'Timid'], ['심심한', 'Bored'], ['바쁜', 'Busy'],
  ['한가한', 'Idle'], ['부지런한', 'Diligent'], ['게으른', 'Lazy'], ['깔끔한', 'Tidy'], ['털털한', 'Easygoing'], ['유쾌한', 'Jolly'], ['진지한', 'Serious'], ['신비한', 'Mystic'], ['비밀스러운', 'Secret'], ['전설의', 'Legendary'],
  ['빛나는', 'Shiny'], ['눈부신', 'Dazzling'], ['알록달록', 'Colorful'], ['보송보송', 'Fluffy'], ['폭신한', 'Fuzzy'], ['통통한', 'Chubby'], ['날씬한', 'Slim'], ['튼튼한', 'Strong'], ['씩 웃는', 'Grinning'], ['두근두근', 'Giddy'],
  ['설레는', 'Thrilled'], ['감동한', 'Touched'], ['든든한 친구', 'Loyal'], ['의리 있는', 'Faithful'], ['친절한', 'Friendly'], ['상냥한', 'Tender'], ['엄청난', 'Mighty'], ['소심한', 'Bashful'], ['대담한', 'Bold'], ['현명한', 'Wise'],
];

/** [Korean, English] */
export const NAME_ANIMALS: Array<[string, string]> = [
  ['호랑이', 'Tiger'], ['표범', 'Leopard'], ['반달곰', 'Moon Bear'], ['불곰', 'Brown Bear'], ['늑대', 'Wolf'], ['여우', 'Fox'], ['너구리', 'Raccoon Dog'], ['오소리', 'Badger'], ['수달', 'Otter'], ['담비', 'Marten'],
  ['족제비', 'Weasel'], ['삵', 'Leopard Cat'], ['스라소니', 'Lynx'], ['고라니', 'Water Deer'], ['노루', 'Roe Deer'], ['사슴', 'Deer'], ['산양', 'Goral'], ['사향노루', 'Musk Deer'], ['멧돼지', 'Wild Boar'], ['멧토끼', 'Hare'],
  ['다람쥐', 'Chipmunk'], ['청설모', 'Squirrel'], ['하늘다람쥐', 'Flying Squirrel'], ['고슴도치', 'Hedgehog'], ['두더지', 'Mole'], ['박쥐', 'Bat'], ['물범', 'Seal'], ['바다사자', 'Sea Lion'], ['돌고래', 'Dolphin'], ['상괭이', 'Porpoise'],
  ['고래', 'Whale'], ['우는토끼', 'Pika'], ['진돗개', 'Jindo Dog'], ['삽살개', 'Sapsali'], ['풍산개', 'Pungsan Dog'], ['조랑말', 'Jeju Pony'], ['한우', 'Hanwoo'], ['흑염소', 'Black Goat'], ['고양이', 'Cat'], ['생쥐', 'Mouse'],
  ['까치', 'Magpie'], ['까마귀', 'Crow'], ['참새', 'Sparrow'], ['두루미', 'Crane'], ['황새', 'Stork'], ['따오기', 'Ibis'], ['백로', 'Egret'], ['왜가리', 'Heron'], ['원앙', 'Mandarin Duck'], ['청둥오리', 'Mallard'],
  ['기러기', 'Wild Goose'], ['고니', 'Swan'], ['독수리', 'Vulture'], ['참매', 'Goshawk'], ['매', 'Falcon'], ['수리부엉이', 'Eagle Owl'], ['올빼미', 'Owl'], ['소쩍새', 'Scops Owl'], ['꿩', 'Pheasant'], ['메추라기', 'Quail'],
  ['비둘기', 'Dove'], ['뻐꾸기', 'Cuckoo'], ['딱따구리', 'Woodpecker'], ['제비', 'Swallow'], ['꾀꼬리', 'Oriole'], ['종다리', 'Skylark'], ['박새', 'Tit'], ['동박새', 'White-eye'], ['물총새', 'Kingfisher'], ['팔색조', 'Pitta'],
  ['갈매기', 'Seagull'], ['저어새', 'Spoonbill'], ['가마우지', 'Cormorant'], ['직박구리', 'Bulbul'], ['어치', 'Jay'], ['남생이', 'Pond Turtle'], ['자라', 'Softshell'], ['거북이', 'Turtle'], ['구렁이', 'Rat Snake'], ['도마뱀', 'Lizard'],
  ['개구리', 'Frog'], ['청개구리', 'Tree Frog'], ['맹꽁이', 'Digging Frog'], ['두꺼비', 'Toad'], ['도롱뇽', 'Salamander'], ['잉어', 'Carp'], ['붕어', 'Crucian Carp'], ['쉬리', 'Swiri'], ['은어', 'Sweetfish'], ['연어', 'Salmon'],
  ['메기', 'Catfish'], ['미꾸라지', 'Loach'], ['반딧불이', 'Firefly'], ['잠자리', 'Dragonfly'], ['나비', 'Butterfly'], ['매미', 'Cicada'], ['귀뚜라미', 'Cricket'], ['사슴벌레', 'Stag Beetle'], ['무당벌레', 'Ladybug'], ['꿀벌', 'Honeybee'],
];

/** A name to start with: "스윗한 호랑이" for Korean, "Sweet Tiger" otherwise. Always fits a name's length. */
export function randomName(lang: string, random: () => number = Math.random): string {
  const side = lang === 'ko' ? 0 : 1;
  for (let attempt = 0; attempt < 40; attempt++) {
    const name = `${NAME_MOODS[Math.floor(random() * NAME_MOODS.length)][side]} ${NAME_ANIMALS[Math.floor(random() * NAME_ANIMALS.length)][side]}`;
    if ([...name].length <= NAME_MAX) return name;
  }
  return side === 0 ? '스윗한 호랑이' : 'Sweet Tiger';
}
