import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * What HashChat does for women, shown in onboarding right after "female" is
 * picked (owner, 2026-11-29), with the switch to refuse new chats from men.
 */
export type WomenSafetyCopy = {
  title: string;
  points: [string, string, string, string];
  blockMaleDms: string;
  blockMaleDmsHint: string;
};

type Row = [title: string, p1: string, p2: string, p3: string, p4: string, block: string, hint: string];

const ROWS: Record<PrimaryUiLocale, Row> = {
  ko: ["HashChat은 여성이 안심하고 쓸 수 있게 지켜요", "남성은 얼굴이 보이는 프로필 사진이 있어야 먼저 말을 걸 수 있어요", "남성은 하루에 새로운 사람 3명까지만 대화를 시작할 수 있어요", "여성만 들어올 수 있는 방을 만들 수 있어요", "신고는 한 번에, 비매너·사기 계정은 영구 퇴출해요", "남성의 새 대화 받지 않기", "마이페이지에서 언제든 바꿀 수 있어요"],
  en: ["HashChat keeps women safe here", "Men need a profile photo showing their face before they can message first", "Men can start chats with only 3 new people a day", "You can open rooms only women can join", "Report in one tap; creeps and scammers are banned for good", "Don't get new chats from men", "You can change this anytime on My page"],
  ja: ["HashChatは女性が安心して使えるように守ります", "男性は顔が見えるプロフィール写真がないと先に話しかけられません", "男性が新しく会話を始められるのは1日3人までです", "女性だけが入れるルームを作れます", "通報はワンタップ、マナー違反や詐欺のアカウントは永久追放します", "男性からの新しい会話を受け取らない", "マイページでいつでも変更できます"],
  "zh-CN": ["HashChat 守护女性，让你安心使用", "男性必须有露脸的头像才能先发起聊天", "男性每天最多只能和 3 个新的人开始聊天", "你可以创建只有女性能加入的房间", "一键举报，骚扰和诈骗账号永久封禁", "不接收男性的新聊天", "随时可以在“我的”页面更改"],
  "zh-TW": ["HashChat 守護女性，讓你安心使用", "男性必須有露臉的大頭貼才能先發起聊天", "男性每天最多只能和 3 個新的人開始聊天", "你可以建立只有女性能加入的房間", "一鍵檢舉，騷擾和詐騙帳號永久停權", "不接收男性的新聊天", "隨時可以在「我的」頁面更改"],
  fr: ["HashChat veille à la sécurité des femmes", "Les hommes doivent avoir une photo de profil montrant leur visage avant d’écrire en premier", "Les hommes ne peuvent lancer une discussion qu’avec 3 nouvelles personnes par jour", "Vous pouvez créer des salons réservés aux femmes", "Signalement en un geste ; harceleurs et arnaqueurs bannis pour de bon", "Ne pas recevoir de nouvelles discussions d’hommes", "Modifiable à tout moment dans Mon profil"],
  de: ["HashChat schützt Frauen", "Männer brauchen ein Profilfoto mit sichtbarem Gesicht, bevor sie zuerst schreiben können", "Männer können pro Tag nur mit 3 neuen Personen einen Chat beginnen", "Du kannst Räume nur für Frauen eröffnen", "Melden mit einem Tipp; Belästiger und Betrüger werden dauerhaft gesperrt", "Keine neuen Chats von Männern erhalten", "Jederzeit auf Meiner Seite änderbar"],
  es: ["HashChat cuida de las mujeres", "Los hombres necesitan una foto de perfil donde se vea su cara para escribir primero", "Los hombres solo pueden iniciar chats con 3 personas nuevas al día", "Puedes crear salas solo para mujeres", "Denuncia con un toque; acosadores y estafadores, expulsados para siempre", "No recibir chats nuevos de hombres", "Puedes cambiarlo cuando quieras en Mi página"],
  pt: ["O HashChat protege as mulheres", "Homens precisam de uma foto de perfil que mostre o rosto antes de mandar mensagem primeiro", "Homens só podem começar conversas com 3 pessoas novas por dia", "Você pode criar salas só para mulheres", "Denuncie com um toque; assediadores e golpistas são banidos de vez", "Não receber novas conversas de homens", "Dá para mudar quando quiser em Minha página"],
  it: ["HashChat protegge le donne", "Gli uomini devono avere una foto profilo con il volto visibile per scrivere per primi", "Gli uomini possono iniziare chat solo con 3 persone nuove al giorno", "Puoi creare stanze riservate alle donne", "Segnala con un tocco; molestatori e truffatori banditi per sempre", "Non ricevere nuove chat dagli uomini", "Puoi cambiarlo quando vuoi nella Mia pagina"],
  ru: ["HashChat заботится о безопасности женщин", "Мужчинам нужно фото профиля, где видно лицо, чтобы написать первыми", "Мужчины могут начинать чат только с 3 новыми людьми в день", "Вы можете создавать комнаты только для женщин", "Жалоба в одно касание; хамы и мошенники блокируются навсегда", "Не получать новые чаты от мужчин", "Это можно изменить в любое время на Моей странице"],
  ar: ["HashChat يحمي النساء", "يحتاج الرجال إلى صورة ملف شخصي يظهر فيها وجههم قبل أن يبدؤوا المراسلة", "يمكن للرجال بدء محادثات مع 3 أشخاص جدد فقط يوميًا", "يمكنك إنشاء غرف للنساء فقط", "الإبلاغ بلمسة واحدة، والمتحرشون والمحتالون يُحظرون نهائيًا", "عدم تلقي محادثات جديدة من الرجال", "يمكنك تغيير ذلك في أي وقت من صفحتي"],
  hi: ["HashChat महिलाओं की सुरक्षा का ध्यान रखता है", "पहले मैसेज करने के लिए पुरुषों की प्रोफ़ाइल फ़ोटो में चेहरा दिखना ज़रूरी है", "पुरुष एक दिन में सिर्फ़ 3 नए लोगों से चैट शुरू कर सकते हैं", "आप सिर्फ़ महिलाओं के लिए रूम बना सकती हैं", "एक टैप में रिपोर्ट; बदतमीज़ और धोखेबाज़ हमेशा के लिए बैन", "पुरुषों से नई चैट न लें", "मेरा पेज में कभी भी बदल सकती हैं"],
  th: ["HashChat ดูแลให้ผู้หญิงใช้งานได้อย่างสบายใจ", "ผู้ชายต้องมีรูปโปรไฟล์ที่เห็นใบหน้าก่อนจึงจะทักก่อนได้", "ผู้ชายเริ่มแชตกับคนใหม่ได้วันละ 3 คนเท่านั้น", "คุณสร้างห้องที่เฉพาะผู้หญิงเข้าได้", "แจ้งรายงานได้ในแตะเดียว คนคุกคามและมิจฉาชีพถูกแบนถาวร", "ไม่รับแชตใหม่จากผู้ชาย", "เปลี่ยนได้ทุกเมื่อในหน้าของฉัน"],
  vi: ["HashChat bảo vệ để phụ nữ yên tâm sử dụng", "Nam giới phải có ảnh hồ sơ thấy rõ mặt mới được nhắn tin trước", "Nam giới chỉ được bắt đầu trò chuyện với 3 người mới mỗi ngày", "Bạn có thể tạo phòng chỉ dành cho nữ", "Báo cáo chỉ một chạm; kẻ quấy rối và lừa đảo bị cấm vĩnh viễn", "Không nhận cuộc trò chuyện mới từ nam giới", "Bạn có thể đổi bất cứ lúc nào ở Trang của tôi"],
};

export function resolveWomenSafetyCopy(rawLocale: string): WomenSafetyCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  const row = ROWS[locale] ?? ROWS.en;
  return { title: row[0], points: [row[1], row[2], row[3], row[4]], blockMaleDms: row[5], blockMaleDmsHint: row[6] };
}
