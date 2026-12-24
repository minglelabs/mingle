import { resolveLegalDocumentLocale, resolveSupportedLocaleTag, type LegalDocumentLocale } from '@/i18n/config'

// The stage of an open room's voice talk (speakers on it, listeners below, a
// raised hand, the host moving people on and off), in the 15 primary UI languages.
export type VoiceStageCopy = {
  raiseHand: string
  lowerHand: string
  /** Heading of the row of people who only listen. */
  listeners: string
  /** The host's button on a listener: asks them up. */
  toStage: string
  /** The same button while the listener has not answered. */
  invited: string
  /** To the host, once the invitation is sent. */
  inviteSent: string
  /** The question the listener gets, and its two answers. */
  inviteTitle: (hostName: string) => string
  inviteTitleNoName: string
  inviteHint: string
  inviteAccept: string
  inviteDecline: string
  /** The host's button on a speaker. */
  offStage: string
  /** A speaker's own button. */
  stepDown: string
  /** A listener's own button on an open stage (Royce's room): go up and take the mic. */
  stepUp: string
  stageFull: string
  /** Shown to someone the host just put on the stage. */
  onStageNow: string
  failed: string
}

const COPY: Record<LegalDocumentLocale, VoiceStageCopy> = {
  ko: { raiseHand: '손들기', lowerHand: '손 내리기', listeners: '듣는 사람', toStage: '무대로 초대하기', invited: '초대했어요', inviteSent: '초대를 보냈어요', inviteTitle: (name) => `${name}님이 무대로 초대했어요`, inviteTitleNoName: '무대로 초대받았어요', inviteHint: '올라가면 마이크가 켜져요', inviteAccept: '올라가기', inviteDecline: '거절', offStage: '무대에서 내리기', stepDown: '무대에서 내려가기', stepUp: '무대 올라가기', stageFull: '무대가 다 찼어요', onStageNow: '무대에 올라왔어요. 이제 말할 수 있어요', failed: '하지 못했어요' },
  en: { raiseHand: 'Raise hand', lowerHand: 'Lower hand', listeners: 'Listening', toStage: 'Invite to the stage', invited: 'Invited', inviteSent: 'Invitation sent', inviteTitle: (name) => `${name} invited you to the stage`, inviteTitleNoName: 'You are invited to the stage', inviteHint: 'Your mic turns on when you go up', inviteAccept: 'Go up', inviteDecline: 'No thanks', offStage: 'Move off the stage', stepDown: 'Step off the stage', stepUp: 'Go on stage', stageFull: 'The stage is full', onStageNow: 'You are on the stage. You can talk now', failed: 'That did not work' },
  ja: { raiseHand: '手を挙げる', lowerHand: '手を下ろす', listeners: '聞いている人', toStage: 'ステージに招待する', invited: '招待中', inviteSent: '招待を送りました', inviteTitle: (name) => `${name}さんがステージに招待しています`, inviteTitleNoName: 'ステージに招待されました', inviteHint: '上がるとマイクがオンになります', inviteAccept: '上がる', inviteDecline: '断る', offStage: 'ステージから下ろす', stepDown: 'ステージを降りる', stepUp: 'ステージに上がる', stageFull: 'ステージが満席です', onStageNow: 'ステージに上がりました。話せます', failed: 'できませんでした' },
  'zh-CN': { raiseHand: '举手', lowerHand: '放下手', listeners: '听众', toStage: '邀请上台', invited: '已邀请', inviteSent: '邀请已发送', inviteTitle: (name) => `${name}邀请你上台`, inviteTitleNoName: '你被邀请上台', inviteHint: '上台后麦克风会打开', inviteAccept: '上台', inviteDecline: '拒绝', offStage: '请下台', stepDown: '下台', stepUp: '上台', stageFull: '台上已满', onStageNow: '你已上台，现在可以发言', failed: '操作失败' },
  'zh-TW': { raiseHand: '舉手', lowerHand: '放下手', listeners: '聽眾', toStage: '邀請上台', invited: '已邀請', inviteSent: '邀請已送出', inviteTitle: (name) => `${name}邀請你上台`, inviteTitleNoName: '你被邀請上台', inviteHint: '上台後麥克風會開啟', inviteAccept: '上台', inviteDecline: '拒絕', offStage: '請下台', stepDown: '下台', stepUp: '上台', stageFull: '台上已滿', onStageNow: '你已上台，現在可以發言', failed: '操作失敗' },
  fr: { raiseHand: 'Lever la main', lowerHand: 'Baisser la main', listeners: 'À l’écoute', toStage: 'Inviter sur scène', invited: 'Invitation envoyée', inviteSent: 'Invitation envoyée', inviteTitle: (name) => `${name} vous invite sur scène`, inviteTitleNoName: 'Vous êtes invité·e sur scène', inviteHint: 'Votre micro s’allume quand vous montez', inviteAccept: 'Monter', inviteDecline: 'Refuser', offStage: 'Faire descendre de scène', stepDown: 'Descendre de scène', stepUp: 'Monter sur scène', stageFull: 'La scène est pleine', onStageNow: 'Vous êtes sur scène. Vous pouvez parler', failed: 'Cela n’a pas fonctionné' },
  de: { raiseHand: 'Hand heben', lowerHand: 'Hand senken', listeners: 'Hören zu', toStage: 'Auf die Bühne einladen', invited: 'Eingeladen', inviteSent: 'Einladung gesendet', inviteTitle: (name) => `${name} lädt dich auf die Bühne ein`, inviteTitleNoName: 'Du bist auf die Bühne eingeladen', inviteHint: 'Oben geht dein Mikrofon an', inviteAccept: 'Auf die Bühne', inviteDecline: 'Ablehnen', offStage: 'Von der Bühne nehmen', stepDown: 'Bühne verlassen', stepUp: 'Auf die Bühne', stageFull: 'Die Bühne ist voll', onStageNow: 'Du bist auf der Bühne. Du kannst jetzt sprechen', failed: 'Das hat nicht geklappt' },
  es: { raiseHand: 'Levantar la mano', lowerHand: 'Bajar la mano', listeners: 'Escuchando', toStage: 'Invitar al escenario', invited: 'Invitación enviada', inviteSent: 'Invitación enviada', inviteTitle: (name) => `${name} te invita al escenario`, inviteTitleNoName: 'Te invitan al escenario', inviteHint: 'Tu micrófono se enciende al subir', inviteAccept: 'Subir', inviteDecline: 'Rechazar', offStage: 'Bajar del escenario', stepDown: 'Bajar del escenario', stepUp: 'Subir al escenario', stageFull: 'El escenario está lleno', onStageNow: 'Estás en el escenario. Ya puedes hablar', failed: 'No se pudo hacer' },
  pt: { raiseHand: 'Levantar a mão', lowerHand: 'Baixar a mão', listeners: 'Ouvindo', toStage: 'Convidar ao palco', invited: 'Convite enviado', inviteSent: 'Convite enviado', inviteTitle: (name) => `${name} convidou você ao palco`, inviteTitleNoName: 'Você foi convidado ao palco', inviteHint: 'Seu microfone liga quando você sobe', inviteAccept: 'Subir', inviteDecline: 'Recusar', offStage: 'Tirar do palco', stepDown: 'Sair do palco', stepUp: 'Subir ao palco', stageFull: 'O palco está cheio', onStageNow: 'Você está no palco. Já pode falar', failed: 'Não deu certo' },
  it: { raiseHand: 'Alza la mano', lowerHand: 'Abbassa la mano', listeners: 'In ascolto', toStage: 'Invita sul palco', invited: 'Invito inviato', inviteSent: 'Invito inviato', inviteTitle: (name) => `${name} ti invita sul palco`, inviteTitleNoName: 'Ti invitano sul palco', inviteHint: 'Il microfono si accende quando sali', inviteAccept: 'Sali', inviteDecline: 'Rifiuta', offStage: 'Fai scendere dal palco', stepDown: 'Scendi dal palco', stepUp: 'Sali sul palco', stageFull: 'Il palco è pieno', onStageNow: 'Sei sul palco. Ora puoi parlare', failed: 'Non è riuscito' },
  ru: { raiseHand: 'Поднять руку', lowerHand: 'Опустить руку', listeners: 'Слушают', toStage: 'Пригласить на сцену', invited: 'Приглашение отправлено', inviteSent: 'Приглашение отправлено', inviteTitle: (name) => `${name} приглашает вас на сцену`, inviteTitleNoName: 'Вас приглашают на сцену', inviteHint: 'На сцене включится микрофон', inviteAccept: 'Выйти', inviteDecline: 'Отказаться', offStage: 'Убрать со сцены', stepDown: 'Уйти со сцены', stepUp: 'Выйти на сцену', stageFull: 'На сцене нет мест', onStageNow: 'Вы на сцене. Можно говорить', failed: 'Не получилось' },
  ar: { raiseHand: 'رفع اليد', lowerHand: 'إنزال اليد', listeners: 'المستمعون', toStage: 'دعوة إلى المنصة', invited: 'تمت الدعوة', inviteSent: 'تم إرسال الدعوة', inviteTitle: (name) => `يدعوك ${name} إلى المنصة`, inviteTitleNoName: 'أنت مدعو إلى المنصة', inviteHint: 'سيعمل الميكروفون عند صعودك', inviteAccept: 'صعود', inviteDecline: 'رفض', offStage: 'إنزال من المنصة', stepDown: 'النزول من المنصة', stepUp: 'الصعود إلى المنصة', stageFull: 'المنصة ممتلئة', onStageNow: 'أنت على المنصة. يمكنك التحدث الآن', failed: 'لم ينجح ذلك' },
  hi: { raiseHand: 'हाथ उठाएँ', lowerHand: 'हाथ नीचे करें', listeners: 'सुन रहे हैं', toStage: 'मंच पर बुलाएँ', invited: 'बुलाया गया', inviteSent: 'निमंत्रण भेज दिया', inviteTitle: (name) => `${name} ने आपको मंच पर बुलाया है`, inviteTitleNoName: 'आपको मंच पर बुलाया गया है', inviteHint: 'मंच पर जाते ही माइक चालू हो जाएगा', inviteAccept: 'मंच पर जाएँ', inviteDecline: 'मना करें', offStage: 'मंच से उतारें', stepDown: 'मंच से उतरें', stepUp: 'मंच पर जाएँ', stageFull: 'मंच भर गया है', onStageNow: 'आप मंच पर हैं। अब बोल सकते हैं', failed: 'यह नहीं हो सका' },
  th: { raiseHand: 'ยกมือ', lowerHand: 'เอามือลง', listeners: 'ผู้ฟัง', toStage: 'เชิญขึ้นเวที', invited: 'เชิญแล้ว', inviteSent: 'ส่งคำเชิญแล้ว', inviteTitle: (name) => `${name} เชิญคุณขึ้นเวที`, inviteTitleNoName: 'คุณได้รับเชิญขึ้นเวที', inviteHint: 'ไมค์จะเปิดเมื่อคุณขึ้นเวที', inviteAccept: 'ขึ้นเวที', inviteDecline: 'ปฏิเสธ', offStage: 'ให้ลงจากเวที', stepDown: 'ลงจากเวที', stepUp: 'ขึ้นเวที', stageFull: 'เวทีเต็มแล้ว', onStageNow: 'คุณอยู่บนเวทีแล้ว พูดได้เลย', failed: 'ทำไม่สำเร็จ' },
  vi: { raiseHand: 'Giơ tay', lowerHand: 'Hạ tay', listeners: 'Đang nghe', toStage: 'Mời lên sân khấu', invited: 'Đã mời', inviteSent: 'Đã gửi lời mời', inviteTitle: (name) => `${name} mời bạn lên sân khấu`, inviteTitleNoName: 'Bạn được mời lên sân khấu', inviteHint: 'Micro sẽ bật khi bạn lên', inviteAccept: 'Lên sân khấu', inviteDecline: 'Từ chối', offStage: 'Mời xuống sân khấu', stepDown: 'Rời sân khấu', stepUp: 'Lên sân khấu', stageFull: 'Sân khấu đã đầy', onStageNow: 'Bạn đã lên sân khấu. Giờ có thể nói', failed: 'Không thực hiện được' },
}

export function voiceStageCopy(locale: string): VoiceStageCopy {
  return COPY[resolveLegalDocumentLocale(resolveSupportedLocaleTag(locale) || 'en')] ?? COPY.en
}
