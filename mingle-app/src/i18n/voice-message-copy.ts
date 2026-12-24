import { DEFAULT_LOCALE, resolveLegalDocumentLocale, resolveSupportedLocaleTag, type LegalDocumentLocale } from '@/i18n/config'

export type VoiceMessageCopy = {
  /** The item in the "+" panel, the list preview and the push. */
  name: string
  holdToTalk: string
  /** On the lit area as a hold begins, before "release to send". */
  keepHolding: string
  releaseToSend: string
  releaseToCancel: string
  /** Under the cancel circle while recording. */
  cancel: string
  /** While the microphone opens: nothing is recorded yet. */
  starting: string
  recording: string
  sending: string
  sent: string
  /** On a sent bubble, until its words are written down. */
  transcribing: string
  tooShort: string
  /** "{n}" seconds left before it is sent on its own. */
  secondsLeft: string
  failed: string
  retry: string
  noMicrophone: string
  play: string
  pause: string
  playFailed: string
  keyboard: string
}

const COPY = {
  ko: { name: '음성 메시지', holdToTalk: '꾹 눌러서 말하기', keepHolding: '계속 누르고 있으세요', releaseToSend: '손을 떼면 전송', releaseToCancel: '손을 떼면 취소', cancel: '취소', starting: '마이크 켜는 중…', recording: '녹음 중', sending: '보내는 중…', sent: '보냈어요', transcribing: '글로 옮기는 중…', tooShort: '너무 짧아요', secondsLeft: '{n}초 남음', failed: '음성 메시지를 보내지 못했어요', retry: '다시 보내기', noMicrophone: '마이크를 쓸 수 없어요. 설정에서 마이크 권한을 켜 주세요.', play: '음성 메시지 재생', pause: '일시정지', playFailed: '음성 메시지를 재생하지 못했어요', keyboard: '키보드' },
  en: { name: 'Voice message', holdToTalk: 'Hold to talk', keepHolding: 'Keep holding', releaseToSend: 'Release to send', releaseToCancel: 'Release to cancel', cancel: 'Cancel', starting: 'Turning on the mic…', recording: 'Recording', sending: 'Sending…', sent: 'Sent', transcribing: 'Writing it down…', tooShort: 'Too short', secondsLeft: '{n}s left', failed: 'Couldn’t send the voice message', retry: 'Send again', noMicrophone: 'The microphone isn’t available. Turn on microphone access in Settings.', play: 'Play voice message', pause: 'Pause', playFailed: 'Couldn’t play the voice message', keyboard: 'Keyboard' },
  ja: { name: 'ボイスメッセージ', holdToTalk: '長押しして話す', keepHolding: 'そのまま押し続けてください', releaseToSend: '指を離して送信', releaseToCancel: '指を離してキャンセル', cancel: 'キャンセル', starting: 'マイクを準備中…', recording: '録音中', sending: '送信中…', sent: '送信しました', transcribing: '文字に変換中…', tooShort: '短すぎます', secondsLeft: '残り{n}秒', failed: 'ボイスメッセージを送信できませんでした', retry: '再送信', noMicrophone: 'マイクを使用できません。設定でマイクを許可してください。', play: 'ボイスメッセージを再生', pause: '一時停止', playFailed: 'ボイスメッセージを再生できませんでした', keyboard: 'キーボード' },
  'zh-CN': { name: '语音消息', holdToTalk: '按住 说话', keepHolding: '请继续按住', releaseToSend: '松开 发送', releaseToCancel: '松开 取消', cancel: '取消', starting: '正在打开麦克风…', recording: '录音中', sending: '发送中…', sent: '已发送', transcribing: '正在转文字…', tooShort: '说话时间太短', secondsLeft: '还剩 {n} 秒', failed: '语音消息发送失败', retry: '重新发送', noMicrophone: '无法使用麦克风，请在设置中开启麦克风权限。', play: '播放语音消息', pause: '暂停', playFailed: '无法播放语音消息', keyboard: '键盘' },
  'zh-TW': { name: '語音訊息', holdToTalk: '按住 說話', keepHolding: '請繼續按住', releaseToSend: '放開 傳送', releaseToCancel: '放開 取消', cancel: '取消', starting: '正在開啟麥克風…', recording: '錄音中', sending: '傳送中…', sent: '已傳送', transcribing: '正在轉文字…', tooShort: '說話時間太短', secondsLeft: '還剩 {n} 秒', failed: '語音訊息傳送失敗', retry: '重新傳送', noMicrophone: '無法使用麥克風，請在設定中開啟麥克風權限。', play: '播放語音訊息', pause: '暫停', playFailed: '無法播放語音訊息', keyboard: '鍵盤' },
  fr: { name: 'Message vocal', holdToTalk: 'Maintenir pour parler', keepHolding: 'Restez appuyé', releaseToSend: 'Relâcher pour envoyer', releaseToCancel: 'Relâcher pour annuler', cancel: 'Annuler', starting: 'Activation du micro…', recording: 'Enregistrement', sending: 'Envoi…', sent: 'Envoyé', transcribing: 'Transcription…', tooShort: 'Trop court', secondsLeft: '{n} s restantes', failed: 'Impossible d’envoyer le message vocal', retry: 'Renvoyer', noMicrophone: 'Micro indisponible. Autorisez le micro dans les réglages.', play: 'Écouter le message vocal', pause: 'Mettre en pause', playFailed: 'Impossible de lire le message vocal', keyboard: 'Clavier' },
  de: { name: 'Sprachnachricht', holdToTalk: 'Zum Sprechen halten', keepHolding: 'Weiter gedrückt halten', releaseToSend: 'Loslassen zum Senden', releaseToCancel: 'Loslassen zum Abbrechen', cancel: 'Abbrechen', starting: 'Mikrofon wird aktiviert…', recording: 'Aufnahme läuft', sending: 'Wird gesendet…', sent: 'Gesendet', transcribing: 'Wird in Text umgewandelt…', tooShort: 'Zu kurz', secondsLeft: 'Noch {n} s', failed: 'Sprachnachricht konnte nicht gesendet werden', retry: 'Erneut senden', noMicrophone: 'Mikrofon nicht verfügbar. Erlaube den Zugriff in den Einstellungen.', play: 'Sprachnachricht abspielen', pause: 'Anhalten', playFailed: 'Sprachnachricht konnte nicht abgespielt werden', keyboard: 'Tastatur' },
  es: { name: 'Mensaje de voz', holdToTalk: 'Mantén pulsado para hablar', keepHolding: 'Sigue pulsando', releaseToSend: 'Suelta para enviar', releaseToCancel: 'Suelta para cancelar', cancel: 'Cancelar', starting: 'Activando el micrófono…', recording: 'Grabando', sending: 'Enviando…', sent: 'Enviado', transcribing: 'Pasando a texto…', tooShort: 'Demasiado corto', secondsLeft: 'Quedan {n} s', failed: 'No se pudo enviar el mensaje de voz', retry: 'Reenviar', noMicrophone: 'El micrófono no está disponible. Activa el permiso en Ajustes.', play: 'Reproducir mensaje de voz', pause: 'Pausa', playFailed: 'No se pudo reproducir el mensaje de voz', keyboard: 'Teclado' },
  pt: { name: 'Mensagem de voz', holdToTalk: 'Segure para falar', keepHolding: 'Continue segurando', releaseToSend: 'Solte para enviar', releaseToCancel: 'Solte para cancelar', cancel: 'Cancelar', starting: 'Ativando o microfone…', recording: 'Gravando', sending: 'Enviando…', sent: 'Enviado', transcribing: 'Convertendo em texto…', tooShort: 'Muito curto', secondsLeft: 'Faltam {n} s', failed: 'Não foi possível enviar a mensagem de voz', retry: 'Reenviar', noMicrophone: 'Microfone indisponível. Ative a permissão nos Ajustes.', play: 'Ouvir mensagem de voz', pause: 'Pausar', playFailed: 'Não foi possível reproduzir a mensagem de voz', keyboard: 'Teclado' },
  it: { name: 'Messaggio vocale', holdToTalk: 'Tieni premuto per parlare', keepHolding: 'Continua a tenere premuto', releaseToSend: 'Rilascia per inviare', releaseToCancel: 'Rilascia per annullare', cancel: 'Annulla', starting: 'Attivazione del microfono…', recording: 'Registrazione in corso', sending: 'Invio…', sent: 'Inviato', transcribing: 'Trascrizione in corso…', tooShort: 'Troppo breve', secondsLeft: '{n} s rimasti', failed: 'Impossibile inviare il messaggio vocale', retry: 'Invia di nuovo', noMicrophone: 'Microfono non disponibile. Consenti l’accesso nelle Impostazioni.', play: 'Riproduci messaggio vocale', pause: 'Pausa', playFailed: 'Impossibile riprodurre il messaggio vocale', keyboard: 'Tastiera' },
  ru: { name: 'Голосовое сообщение', holdToTalk: 'Удерживайте и говорите', keepHolding: 'Продолжайте удерживать', releaseToSend: 'Отпустите, чтобы отправить', releaseToCancel: 'Отпустите, чтобы отменить', cancel: 'Отмена', starting: 'Включаем микрофон…', recording: 'Идёт запись', sending: 'Отправка…', sent: 'Отправлено', transcribing: 'Переводим в текст…', tooShort: 'Слишком коротко', secondsLeft: 'Осталось {n} с', failed: 'Не удалось отправить голосовое сообщение', retry: 'Отправить снова', noMicrophone: 'Микрофон недоступен. Разрешите доступ в настройках.', play: 'Прослушать голосовое сообщение', pause: 'Пауза', playFailed: 'Не удалось воспроизвести голосовое сообщение', keyboard: 'Клавиатура' },
  ar: { name: 'رسالة صوتية', holdToTalk: 'اضغط مطولًا للتحدث', keepHolding: 'استمر في الضغط', releaseToSend: 'ارفع إصبعك للإرسال', releaseToCancel: 'ارفع إصبعك للإلغاء', cancel: 'إلغاء', starting: 'جارٍ تشغيل الميكروفون…', recording: 'جارٍ التسجيل', sending: 'جارٍ الإرسال…', sent: 'تم الإرسال', transcribing: 'جارٍ التحويل إلى نص…', tooShort: 'قصيرة جدًا', secondsLeft: 'بقي {n} ث', failed: 'تعذّر إرسال الرسالة الصوتية', retry: 'إعادة الإرسال', noMicrophone: 'الميكروفون غير متاح. اسمح باستخدامه من الإعدادات.', play: 'تشغيل الرسالة الصوتية', pause: 'إيقاف مؤقت', playFailed: 'تعذّر تشغيل الرسالة الصوتية', keyboard: 'لوحة المفاتيح' },
  hi: { name: 'वॉइस मैसेज', holdToTalk: 'बोलने के लिए दबाए रखें', keepHolding: 'दबाए रखें', releaseToSend: 'भेजने के लिए छोड़ें', releaseToCancel: 'रद्द करने के लिए छोड़ें', cancel: 'रद्द करें', starting: 'माइक चालू हो रहा है…', recording: 'रिकॉर्डिंग हो रही है', sending: 'भेजा जा रहा है…', sent: 'भेज दिया', transcribing: 'टेक्स्ट में बदला जा रहा है…', tooShort: 'बहुत छोटा है', secondsLeft: '{n} सेकंड बाकी', failed: 'वॉइस मैसेज नहीं भेजा जा सका', retry: 'फिर से भेजें', noMicrophone: 'माइक उपलब्ध नहीं है। सेटिंग्स में माइक की अनुमति दें।', play: 'वॉइस मैसेज चलाएँ', pause: 'रोकें', playFailed: 'वॉइस मैसेज नहीं चल सका', keyboard: 'कीबोर्ड' },
  th: { name: 'ข้อความเสียง', holdToTalk: 'กดค้างเพื่อพูด', keepHolding: 'กดค้างไว้ต่อไป', releaseToSend: 'ปล่อยเพื่อส่ง', releaseToCancel: 'ปล่อยเพื่อยกเลิก', cancel: 'ยกเลิก', starting: 'กำลังเปิดไมโครโฟน…', recording: 'กำลังบันทึก', sending: 'กำลังส่ง…', sent: 'ส่งแล้ว', transcribing: 'กำลังแปลงเป็นข้อความ…', tooShort: 'สั้นเกินไป', secondsLeft: 'เหลือ {n} วินาที', failed: 'ส่งข้อความเสียงไม่สำเร็จ', retry: 'ส่งอีกครั้ง', noMicrophone: 'ใช้ไมโครโฟนไม่ได้ โปรดอนุญาตไมโครโฟนในการตั้งค่า', play: 'เล่นข้อความเสียง', pause: 'หยุดชั่วคราว', playFailed: 'เล่นข้อความเสียงไม่ได้', keyboard: 'แป้นพิมพ์' },
  vi: { name: 'Tin nhắn thoại', holdToTalk: 'Giữ để nói', keepHolding: 'Tiếp tục giữ', releaseToSend: 'Thả để gửi', releaseToCancel: 'Thả để hủy', cancel: 'Hủy', starting: 'Đang bật micrô…', recording: 'Đang ghi âm', sending: 'Đang gửi…', sent: 'Đã gửi', transcribing: 'Đang chuyển thành văn bản…', tooShort: 'Quá ngắn', secondsLeft: 'Còn {n} giây', failed: 'Không gửi được tin nhắn thoại', retry: 'Gửi lại', noMicrophone: 'Không dùng được micrô. Hãy bật quyền micrô trong Cài đặt.', play: 'Phát tin nhắn thoại', pause: 'Tạm dừng', playFailed: 'Không phát được tin nhắn thoại', keyboard: 'Bàn phím' },
} satisfies Record<LegalDocumentLocale, VoiceMessageCopy>

export function resolveVoiceMessageCopy(locale: string): VoiceMessageCopy {
  return COPY[resolveLegalDocumentLocale(resolveSupportedLocaleTag(locale) ?? DEFAULT_LOCALE)] ?? COPY.en
}

/** The push's text in every language (each recipient sees their own). */
export function voiceMessagePushTranslations(): Record<string, string> {
  return Object.fromEntries(Object.entries(COPY).map(([language, copy]) => [language, `🎤 ${copy.name}`]))
}
