import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** Leaving the explore tab without going dormant (owner, 2026-12-29; `User.exploreHidden`). */
export type ExploreVisibilityCopy = {
  /** The switch, on by default. */
  title: string;
  /** Under the switch: what turning it off does, for both sides. */
  hint: string;
  /** On the explore tab while it is off. */
  offTitle: string;
  offBody: string;
  /** Turns it on again. */
  showAgain: string;
  search: string;
  failed: string;
};

type Row = [title: string, hint: string, offTitle: string, offBody: string, showAgain: string, search: string, failed: string];

const ROWS: Record<PrimaryUiLocale, Row> = {
  ko: ["탐색에 내 프로필 보이기", "끄면 다른 사람의 탐색에 내가 나오지 않고, 나도 탐색 목록을 볼 수 없어요. 검색은 서로 그대로 할 수 있어요.", "탐색에서 내 프로필을 숨겼어요", "다른 사람의 탐색에 내가 나오지 않고, 나도 탐색 목록을 볼 수 없어요. 이름이나 아이디로 검색하는 건 서로 그대로 할 수 있어요.", "다시 보이기", "검색하기", "바꾸지 못했어요. 다시 시도해 주세요."],
  en: ["Show my profile on Explore", "When off, you don’t appear on Explore and you can’t browse it either. Search still works both ways.", "Your profile is hidden from Explore", "You don’t appear on other people’s Explore, and you can’t browse it either. Searching by name or ID still works both ways.", "Show me again", "Search", "Couldn’t change it. Please try again."],
  ja: ["探すタブに自分を表示する", "オフにすると、ほかの人の探すタブに表示されず、自分も一覧を見られません。検索はお互いにそのまま使えます。", "探すタブで自分を非表示にしています", "ほかの人の探すタブに表示されず、自分も一覧を見られません。名前やIDでの検索はお互いにそのまま使えます。", "もう一度表示する", "検索する", "変更できませんでした。もう一度お試しください。"],
  "zh-CN": ["在探索页显示我的资料", "关闭后，你不会出现在别人的探索页，你也看不到探索列表。双方仍可互相搜索。", "你已在探索页隐藏自己", "你不会出现在别人的探索页，你也看不到探索列表。双方仍可按名字或 ID 互相搜索。", "重新显示", "搜索", "更改失败，请重试。"],
  "zh-TW": ["在探索頁顯示我的檔案", "關閉後，你不會出現在別人的探索頁，你也看不到探索列表。雙方仍可互相搜尋。", "你已在探索頁隱藏自己", "你不會出現在別人的探索頁，你也看不到探索列表。雙方仍可用名字或 ID 互相搜尋。", "重新顯示", "搜尋", "變更失敗，請再試一次。"],
  fr: ["Afficher mon profil dans Explorer", "Si vous désactivez, vous n’apparaissez plus dans Explorer et vous ne pouvez plus le parcourir. La recherche marche toujours dans les deux sens.", "Votre profil est masqué dans Explorer", "Vous n’apparaissez pas dans Explorer chez les autres et vous ne pouvez pas le parcourir non plus. La recherche par nom ou identifiant marche toujours dans les deux sens.", "M’afficher à nouveau", "Rechercher", "Modification impossible. Réessayez."],
  de: ["Mein Profil unter Entdecken zeigen", "Wenn aus, erscheinst du nicht unter Entdecken und kannst dort auch niemanden durchsehen. Die Suche geht weiter in beide Richtungen.", "Dein Profil ist unter Entdecken verborgen", "Du erscheinst bei anderen nicht unter Entdecken und kannst dort auch niemanden durchsehen. Die Suche nach Name oder ID geht weiter in beide Richtungen.", "Wieder zeigen", "Suchen", "Das hat nicht geklappt. Bitte versuche es noch einmal."],
  es: ["Mostrar mi perfil en Explorar", "Si lo desactivas, no apareces en Explorar y tampoco puedes ver la lista. La búsqueda sigue funcionando para ambos.", "Tu perfil está oculto en Explorar", "No apareces en Explorar de los demás y tampoco puedes ver la lista. La búsqueda por nombre o ID sigue funcionando para ambos.", "Volver a mostrarme", "Buscar", "No se pudo cambiar. Inténtalo de nuevo."],
  pt: ["Mostrar meu perfil em Explorar", "Se desativar, você não aparece em Explorar e também não pode ver a lista. A busca continua funcionando para os dois lados.", "Seu perfil está oculto em Explorar", "Você não aparece no Explorar dos outros e também não pode ver a lista. A busca por nome ou ID continua funcionando para os dois lados.", "Voltar a aparecer", "Buscar", "Não foi possível alterar. Tente de novo."],
  it: ["Mostra il mio profilo in Esplora", "Se lo disattivi, non appari in Esplora e non puoi nemmeno sfogliarlo. La ricerca funziona ancora per entrambi.", "Il tuo profilo è nascosto in Esplora", "Non appari in Esplora agli altri e non puoi nemmeno sfogliarlo. La ricerca per nome o ID funziona ancora per entrambi.", "Mostrami di nuovo", "Cerca", "Modifica non riuscita. Riprova."],
  ru: ["Показывать мой профиль в «Поиске людей»", "Если выключить, вас не будет в «Поиске людей», и вы сами не увидите этот список. Искать друг друга по имени по-прежнему можно.", "Ваш профиль скрыт из «Поиска людей»", "Вас нет в «Поиске людей» у других, и вы сами не видите этот список. Искать друг друга по имени или ID по-прежнему можно.", "Показывать снова", "Искать", "Не удалось изменить. Попробуйте ещё раз."],
  ar: ["إظهار ملفي في الاستكشاف", "عند الإيقاف لن تظهر في الاستكشاف ولن تتمكن أنت من تصفحه أيضًا. يبقى البحث متاحًا للطرفين.", "ملفك مخفي من الاستكشاف", "لا تظهر في الاستكشاف لدى الآخرين ولا يمكنك تصفحه أيضًا. يبقى البحث بالاسم أو المعرّف متاحًا للطرفين.", "إظهاري من جديد", "بحث", "تعذّر التغيير. حاول مرة أخرى."],
  hi: ["एक्सप्लोर में मेरी प्रोफ़ाइल दिखाएँ", "बंद करने पर आप एक्सप्लोर में नहीं दिखेंगे और खुद भी उसकी सूची नहीं देख पाएँगे। खोज दोनों तरफ़ से चलती रहेगी।", "आपकी प्रोफ़ाइल एक्सप्लोर में छिपी है", "आप दूसरों के एक्सप्लोर में नहीं दिखते और खुद भी उसकी सूची नहीं देख सकते। नाम या आईडी से खोज दोनों तरफ़ से चलती रहेगी।", "फिर से दिखाएँ", "खोजें", "बदला नहीं जा सका। फिर कोशिश करें।"],
  th: ["แสดงโปรไฟล์ของฉันในหน้าสำรวจ", "ถ้าปิด คุณจะไม่ปรากฏในหน้าสำรวจ และคุณก็ดูรายชื่อในหน้านั้นไม่ได้เช่นกัน ทั้งสองฝ่ายยังค้นหากันได้ตามปกติ", "โปรไฟล์ของคุณถูกซ่อนจากหน้าสำรวจ", "คุณไม่ปรากฏในหน้าสำรวจของคนอื่น และคุณก็ดูรายชื่อในหน้านั้นไม่ได้เช่นกัน ทั้งสองฝ่ายยังค้นหาด้วยชื่อหรือไอดีได้ตามปกติ", "แสดงอีกครั้ง", "ค้นหา", "เปลี่ยนไม่สำเร็จ ลองอีกครั้ง"],
  vi: ["Hiện hồ sơ của tôi ở mục Khám phá", "Khi tắt, bạn không xuất hiện ở mục Khám phá và cũng không xem được danh sách đó. Hai bên vẫn tìm kiếm nhau được.", "Hồ sơ của bạn đang ẩn khỏi mục Khám phá", "Bạn không xuất hiện ở mục Khám phá của người khác và cũng không xem được danh sách đó. Hai bên vẫn tìm nhau bằng tên hoặc ID được.", "Hiện lại", "Tìm kiếm", "Không đổi được. Vui lòng thử lại."],
};

export function resolveExploreVisibilityCopy(rawLocale: string): ExploreVisibilityCopy {
  const row = ROWS[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"] ?? ROWS.en;
  return { title: row[0], hint: row[1], offTitle: row[2], offBody: row[3], showAgain: row[4], search: row[5], failed: row[6] };
}
