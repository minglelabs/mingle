import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * The attendance stamp card on my page (owner, 2026-12-02): one stamp a day,
 * and a full week of seven in a row pays more. {coins} {bonus} {day} are
 * filled in (see src/server/coins/attendance.ts).
 */
export type AttendanceCopy = {
  title: string;
  /** What a day's stamp pays. */
  body: string;
  /** What seven days in a row pay on top. */
  bonusBody: string;
  /** The button that stamps today. */
  stamp: string;
  /** After stamping. */
  done: string;
  /** After stamping the seventh day. */
  doneBonus: string;
  ok: string;
  close: string;
  failed: string;
};

type Row = [title: string, body: string, bonusBody: string, stamp: string, done: string, doneBonus: string, ok: string, close: string, failed: string];

const ROWS: Record<PrimaryUiLocale, Row> = {
  ko: ["출석 도장", "하루에 한 번 도장을 찍으면 {coins}해씨를 드려요.", "7일 연속으로 꽉 채우면 {bonus}해씨를 더 드려요!", "오늘 도장 찍기 · +{coins}해씨", "{day}일째 도장 완료! +{coins}해씨", "7일을 꽉 채웠어요! {bonus}해씨를 더 받았어요", "확인", "닫기", "도장을 찍지 못했어요. 다시 시도해 주세요."],
  en: ["Daily stamp", "Stamp once a day and get {coins} Hash.", "Fill all 7 days in a row and get {bonus} Hash more!", "Stamp today · +{coins} Hash", "Day {day} stamped! +{coins} Hash", "All 7 days filled! You got {bonus} Hash more", "OK", "Close", "Couldn't stamp. Please try again."],
  ja: ["出席スタンプ", "1日1回スタンプを押すと{coins}ハッシュもらえます。", "7日連続でそろえると、さらに{bonus}ハッシュ！", "今日のスタンプを押す · +{coins}ハッシュ", "{day}日目のスタンプ完了！+{coins}ハッシュ", "7日そろいました！さらに{bonus}ハッシュもらいました", "OK", "閉じる", "スタンプを押せませんでした。もう一度お試しください。"],
  "zh-CN": ["签到盖章", "每天盖一次章，可得 {coins} 哈希。", "连续盖满 7 天，再送 {bonus} 哈希！", "今天盖章 · +{coins} 哈希", "第 {day} 天盖章完成！+{coins} 哈希", "7 天已盖满！额外获得 {bonus} 哈希", "好的", "关闭", "盖章失败，请再试一次。"],
  "zh-TW": ["簽到蓋章", "每天蓋一次章，可得 {coins} 哈希。", "連續蓋滿 7 天，再送 {bonus} 哈希！", "今天蓋章 · +{coins} 哈希", "第 {day} 天蓋章完成！+{coins} 哈希", "7 天已蓋滿！額外獲得 {bonus} 哈希", "好的", "關閉", "蓋章失敗，請再試一次。"],
  fr: ["Tampon du jour", "Un tampon par jour vous rapporte {coins} Hash.", "7 jours de suite et vous recevez {bonus} Hash de plus !", "Tamponner aujourd'hui · +{coins} Hash", "Jour {day} tamponné ! +{coins} Hash", "Les 7 jours sont complets ! {bonus} Hash de plus pour vous", "OK", "Fermer", "Le tampon n'a pas fonctionné. Réessayez."],
  de: ["Tagesstempel", "Einmal am Tag stempeln bringt {coins} Hash.", "7 Tage in Folge voll, und du bekommst {bonus} Hash dazu!", "Heute stempeln · +{coins} Hash", "Tag {day} gestempelt! +{coins} Hash", "Alle 7 Tage voll! Du hast {bonus} Hash dazubekommen", "OK", "Schließen", "Stempeln hat nicht geklappt. Bitte versuch es noch einmal."],
  es: ["Sello diario", "Sella una vez al día y recibe {coins} Hash.", "¡Completa 7 días seguidos y recibe {bonus} Hash más!", "Sellar hoy · +{coins} Hash", "¡Día {day} sellado! +{coins} Hash", "¡7 días completos! Recibiste {bonus} Hash más", "Aceptar", "Cerrar", "No se pudo sellar. Inténtalo de nuevo."],
  pt: ["Carimbo diário", "Carimbe uma vez por dia e ganhe {coins} Hash.", "Complete 7 dias seguidos e ganhe mais {bonus} Hash!", "Carimbar hoje · +{coins} Hash", "Dia {day} carimbado! +{coins} Hash", "7 dias completos! Você ganhou mais {bonus} Hash", "OK", "Fechar", "Não foi possível carimbar. Tente de novo."],
  it: ["Timbro del giorno", "Timbra una volta al giorno e ricevi {coins} Hash.", "Completa 7 giorni di fila e ricevi altri {bonus} Hash!", "Timbra oggi · +{coins} Hash", "Giorno {day} timbrato! +{coins} Hash", "7 giorni completi! Hai ricevuto altri {bonus} Hash", "OK", "Chiudi", "Timbro non riuscito. Riprova."],
  ru: ["Ежедневная отметка", "Отмечайтесь раз в день и получайте {coins} Хэш.", "Соберите 7 дней подряд и получите ещё {bonus} Хэш!", "Отметиться сегодня · +{coins} Хэш", "День {day} отмечен! +{coins} Хэш", "Все 7 дней собраны! Вы получили ещё {bonus} Хэш", "ОК", "Закрыть", "Не удалось отметиться. Попробуйте ещё раз."],
  ar: ["ختم الحضور", "اختم مرة كل يوم واحصل على {coins} هاش.", "أكمل 7 أيام متتالية واحصل على {bonus} هاش إضافية!", "اختم اليوم · +{coins} هاش", "تم ختم اليوم {day}! +{coins} هاش", "اكتملت الأيام السبعة! حصلت على {bonus} هاش إضافية", "حسنًا", "إغلاق", "تعذّر الختم. حاول مرة أخرى."],
  hi: ["रोज़ की मुहर", "दिन में एक बार मुहर लगाएँ और {coins} हैश पाएँ।", "लगातार 7 दिन पूरे करें और {bonus} हैश और पाएँ!", "आज की मुहर लगाएँ · +{coins} हैश", "दिन {day} की मुहर लग गई! +{coins} हैश", "सातों दिन पूरे! आपको {bonus} हैश और मिले", "ठीक है", "बंद करें", "मुहर नहीं लग पाई। फिर से कोशिश करें।"],
  th: ["ตราประทับเช็กอิน", "ประทับตราวันละครั้ง รับ {coins} แฮช", "ครบ 7 วันติดกัน รับเพิ่มอีก {bonus} แฮช!", "ประทับตราวันนี้ · +{coins} แฮช", "ประทับตราวันที่ {day} แล้ว! +{coins} แฮช", "ครบ 7 วันแล้ว! คุณได้รับเพิ่มอีก {bonus} แฮช", "ตกลง", "ปิด", "ประทับตราไม่สำเร็จ ลองอีกครั้ง"],
  vi: ["Điểm danh", "Điểm danh mỗi ngày một lần để nhận {coins} Hash.", "Đủ 7 ngày liên tiếp, bạn nhận thêm {bonus} Hash!", "Điểm danh hôm nay · +{coins} Hash", "Đã điểm danh ngày {day}! +{coins} Hash", "Đủ 7 ngày rồi! Bạn nhận thêm {bonus} Hash", "OK", "Đóng", "Chưa điểm danh được. Hãy thử lại."],
};

export function resolveAttendanceCopy(rawLocale: string): AttendanceCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  const row = ROWS[locale] ?? ROWS.en;
  return {
    title: row[0], body: row[1], bonusBody: row[2], stamp: row[3], done: row[4], doneBonus: row[5],
    ok: row[6], close: row[7], failed: row[8],
  };
}

export function fillAttendance(template: string, values: Record<string, number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? values[key].toLocaleString() : match));
}
