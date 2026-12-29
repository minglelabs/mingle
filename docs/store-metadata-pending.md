# 다음 스토어 릴리스에 반영할 메타데이터

App Store의 키워드·부제·설명·홍보 문구는 **버전마다 따로 저장**되고, 새 버전은 직전 버전의 값을 그대로 물려받습니다.
그래서 `mingle-app/rn/appstore-connect-info/appstore-connect-info.i18n.json`을 고쳐도, 릴리스 때 아래 명령을 돌리기 전에는 App Store에 들어가지 않습니다.

```bash
scripts/devbox ios-appstore-sync-metadata --dry-run
scripts/devbox ios-appstore-sync-metadata
```

Google Play 스토어 정보는 앱 버전과 상관없이 언제든 올릴 수 있습니다(`scripts/google-play-console-sync.mjs --skip-images --skip-details --languages <스크린샷 폴더 이름들>`). `--languages`는 Play 로케일(`ko-KR`)이 아니라 스크린샷 폴더 이름(`ko`, `zh-Hans`, `ar-SA`)으로 맞춥니다.

반영이 끝난 항목은 지우세요.

## 대기 중

- 규칙: 두 스토어 정보는 같은 날 올린다(2026-11-21 사장님 결정).
- 다음 번호는 iOS 135 이상(2.6.6 재빌드 시), Android 128 이상.
- 푸시에 상대 프로필 사진(2026-12-29, 서버는 배포됨, 앱은 다음 버전부터): iPhone은 새 확장 `MinglePush`(`com.minglelabs.mingle.rn.push`)와
  communication notifications 권한이 처음 들어간다. 첫 아카이브 때 자동 서명이 App ID를 새로 등록하므로 서명 오류가 나면 여기부터 본다.
  **iPhone에서 실제 푸시로는 아직 안 봤다**(빌드만 확인). 심사 제출 전에 폰에서 채팅·팔로우 푸시를 받아 사진을 확인할 것. 갤럭시는 확인함.

## 반영 완료

- 2.6.6 (iOS 134, Android 127), 2026-12-29: 2.6.5 뒤에 바뀐 앱 코드 4건.
  - iPhone 보이스톡 에코(#1163, #1164): 통화 중 번역 읽어 주기와 작은 창(PiP)이 통화용 오디오 모드를 바꾸지 않고, 5초마다 에코 제거가 켜져 있는지 보고 꺼졌으면 다시 켠다. 통화가 끝나면 결과가 서버 로그 `[voice] call_audio`에 남는다. **스피커폰 실제 통화로 재지는 않았다.**
  - 같이 보기(#1170): 유튜브 제목·로고를 누르면 앱 화면을 덮지 않고 유튜브 앱이나 브라우저로 열린다.
  - 안드로이드 구글 로그인 취소(#1020): 계정 선택 창에서 뒤로 나오면 2초 뒤 취소로 끝난다(전에는 3분 동안 돌았다).
- 2.6.5 (iOS 133, Android 126): **보이스톡 연결 고침** (2026-12-11~12, `rn/src/nativeVoice.ts`, `rn/src/voice/VoiceRoomHost.tsx`, `rn/src/voice/webSocketCloseBeforeOpen.ts`). 2.6.4까지의 앱은 웹이 대신 처리한다(끊긴 통화는 웹이 앱에 놓으라고 하고, 무대는 전처럼 다시 접속).
  - 2026-12-12에 두 스토어 같은 날 제출: 버전 올림 #998 머지·배포 뒤 `/api/{ios,android}/v2.6.5/client/version-policy` 200 확인. iOS는 새 버전 기록을 만들어 `ios-appstore-sync-metadata`로 릴리스 노트(17개 로케일)를 올리고 133을 붙여 심사 제출(WAITING_FOR_REVIEW). Play는 126을 내부 트랙에 올린 뒤 같은 번들을 프로덕션으로. 다음 버전은 iOS 134 이상(2.6.5 재빌드 시), Android 127 이상.
  - 제출 전에 올린 파일 그대로 확인한 것: IPA·AAB를 풀어 네이티브 네임스페이스와 번들 네임스페이스가 둘 다 `v2.6.5`, 운영 서버 주소만 있음(devbox 주소 없음), QA 브리지 꺼짐, 테스트 광고 ID 없음, 고친 코드(#994, #997) 포함, 배포용 서명. iPhone 11 Pro에 TestFlight 133을 설치해 열었다(운영 서버, 로그인 유지, 대화목록·탭 바). Android는 올린 번들에서 만든 APK(만든 뒤 번들 sha256이 그대로인지 확인)를 에뮬레이터에서 열어 온보딩 화면까지 봤다.
  - 스토어 빌드로 안 본 것: 운영 서버에서의 통화 자체. iPhone에 로그인된 계정이 실제 계정이라 보이스룸에 들어가지 않았고, 에뮬레이터는 로그인하지 않았다. 통화는 같은 코드의 QA 빌드로 로컬 devbox(운영과 같은 음성 서버)에서 본 아래 결과가 전부다.
  - 2026-12-24: 두 스토어에 2.6.5가 나온 것을 확인하고 Railway의 `IOS_CLIENT_LATEST_VERSION`, `ANDROID_CLIENT_LATEST_VERSION`, `*_CLIENT_RECOMMENDED_BELOW_VERSION`을 2.6.4에서 2.6.5로 올렸다. `*_CLIENT_MIN_SUPPORTED_VERSION`은 2.4.1 그대로.
  - 바뀐 것: 끊긴 통화를 앱이 스스로 놓고 "연결이 끊겼어요"를 띄움, 다시 연결하는 동안 "연결 중…", 무대에 올라가도 다시 접속하지 않음, 듣기만 하는 사람의 마이크를 열지 않음, 들어가는 중에 나가면 연결하지 않음.
  - 12-12 추가(앱): iPhone에서 음성 서버가 연결을 받자마자 닫으면(서버·프록시 재시작 때) 다시 붙으려는 시도가 한 번 만에 영영 멈췄다. 목소리는 이어지지만 새로 올라온 사람·무대 변경·통화 끝을 전달받지 못했다. iOS가 이 경우 `close`만 알리고 `error`를 알리지 않아 LiveKit 클라이언트(2.23.0)의 접속 잠금이 풀리지 않는 것이 원인. 앱이 `error`를 먼저 알리게 했다. 2.6.4에도 있던 문제라 스토어 빌드가 나가야 고쳐진다.
  - 12-12 추가(서버·웹, 배포 즉시 모든 앱에 적용): 무대에 올랐던 사람이 통화에서 나간 뒤 라운지를 다시 열면(방에 들어가면 탭 없이 통화에 참여한다) 무대 자리가 그대로 남아 **마이크가 켜진 채** 들어왔다. 이제 자리는 나간 지 30초 안에 돌아올 때만(재접속) 남고, "나가기"를 누르면 바로 내려놓는다.
  - iPhone 11 Pro(iOS 27.2.1, QA 빌드, 로컬 devbox)에서 확인한 것(2026-12-12):
    1. 듣는 사람으로 들어가면 음성 서버에 "말할 수 없음"으로 잡히고 마이크가 열리지 않는다. (이 폰은 마이크 권한이 이미 허용돼 있어 권한 창 자체는 못 봤다.)
    2. 무대에 올라가면 같은 연결에서 0.1초 뒤 목소리가 나가고 상대가 받는다. 내려가면 끊긴다.
    3. 음성 서버가 폰을 내보내면 "연결이 끊겼어요"(4초 뒤 사라짐)와 참여 버튼이 뜨고, 다시 들어가진다.
    4. 같은 계정이 다른 곳에서 들어오면 먼저 있던 폰은 알림 없이 통화에서 나오고, 다시 들어가려 하지 않는다.
    5. 들어간 지 0.08~0.9초에 나가도 음성 서버에 아무것도 남지 않는다.
    6. 신호만 8초 끊김(연결 거부): 화면 변화 없이 같은 연결로 돌아온다(목소리는 그동안에도 이어진다). 20초 끊기고 음성 서버가 폰을 지운 경우: "연결 중…"이 보였다가 무대 자리·마이크까지 돌아온다. 2분 끊김: 44초 뒤 "연결이 끊겼어요".
    7. 위 12-12 앱 고침: 받자마자 닫히는 끊김 8초에 4번 다시 시도하고 9초 뒤 같은 연결로 돌아온다(고치기 전: 1번 시도 후 멈춤).
    8. 무대에서 "나가기" → 앱 다시 켬: 듣는 사람으로 들어온다(고치기 전: 무대에 마이크 켜진 채). 끊겼다가 30초 안에 참여 버튼: 무대 그대로. 40초 뒤: 듣는 사람.
  - Galaxy S9(SM-G960N, 같은 고침이 든 QA 빌드, 로컬 devbox)에서 확인한 것(2026-12-12):
    1. 라운지에 들어가면 탭 없이 듣는 사람으로 참여하고, 음성 서버에 "말할 수 없음"으로 잡히며, 폰의 오디오 기록(`dumpsys audio`)에 녹음이 없다.
    2. 무대에 올라가면 같은 연결에서 녹음이 시작되고 목소리가 나간다. 내려가면 녹음이 멈춘다.
    3. 음성 서버가 폰을 내보내면 "Connection lost"와 참여 버튼이 뜨고, 다시 들어가진다.
    4. 들어간 지 0.5초에 나가도 음성 서버에 아무것도 남지 않는다.
  - 안 본 것: 실제 비행기 모드(폰 설정을 건드리지 않으려고 신호 경로를 Mac에서 끊어서 봤다), 마이크 권한이 없는 폰의 권한 창. Galaxy에서는 같은 계정이 다른 곳에서 들어오는 경우도 안 봤다.
- 2.6.4 (iOS 132, Android 125): 앱 안 별점 요청, TikTok·X·Threads 링크를 앱 밖에서 열기. 2026-12-08에 두 스토어 같은 날 반영: iOS는 새 버전 기록을 만들어 `ios-appstore-sync-metadata`로 릴리스 노트·부제·키워드를 올리고, 카테고리를 API로 바꾼 뒤 심사 제출. Play는 `google-play-console-sync.mjs --skip-images --skip-details --languages ko,en-US`(간단한 설명) 뒤 125를 프로덕션에 올림. 다음 버전은 iOS 133 이상(2.6.4 재빌드 시), Android 126 이상. Play 카테고리는 API로 못 바꿔 콘솔에서 확인해야 한다.
  - 함께 나간 ASO 항목:
    - **검색 최적화(ASO), 2026-12-08** (사장님: 다들 앱스토어 검색으로 들어온다, 핵심은 한국인 친구 사귀기와 실시간 대화). 다음 iOS 버전(2.6.4)과 같은 날 올린다.
      - **App Store 카테고리**: 1차 `UTILITIES` → `SOCIAL_NETWORKING`, 2차 `SOCIAL_NETWORKING` → `EDUCATION`. 동기화 스크립트에 카테고리가 없어서, 새 버전 기록을 만든 뒤 편집 가능한 appInfo에 `PATCH /v1/appInfos/{id}`(primaryCategory, secondaryCategory)로 바꾼다. 비슷한 앱(마음, 미프, K-Friends)은 소셜 네트워킹이다.
      - **부제·키워드 15개 언어**(JSON에 반영됨): 부제를 "한국인과 채팅·통화"로 바꿨다(영어 `Chat & voice talk with Koreans`, 한국어 `언어교환, 실시간 통역 채팅·통화`, 일본어 `言語交換・リアルタイム通訳チャット`). "HashChat"은 한 낱말이라 `chat`이 검색어로 잡히지 않았다. 키워드에서는 제목·부제에 이미 있는 말과 안 먹히는 말(easiest, global, hangout, 제일, 쉬운, 만들기, づくり, 簡単, いちばん)을 빼고, meet·kpop·kdrama·oppa·penpal·외국인친구·일본인친구·영어회화 같은 말을 넣었다. 옛 브랜드 검색어(밍글·mingle·해시챗·translator 계열)는 남겼다.
      - 검색 순위 (2026-12-08, iTunes 검색 API): 미국 `korean friends` 8위, `make korean friends` 20위, `korean pen pal` 28위, `korean chat` 38위. `chat with koreans`, `meet koreans`, `language exchange`는 순위 밖. 한국 `외국인친구` 48위, `언어교환` 순위 밖. 일본 `韓国人 友達` 43위. 대만 `韓國朋友` 12위. 출시 2주 뒤 같은 검색어로 다시 잰다(스크립트 `.devbox-cache` 아님, 스크래치: iTunes `search?term=&country=&entity=software`).
      - **Play 간단한 설명**: 한국어 `외국인 친구와 언어교환. 채팅은 내 언어로 보이고, 통화는 실시간 통역돼요.`, 영어 `Chat and voice talk with Koreans in your own language, translated live.`
      - **앱 안 별점 요청**(2.6.4 빌드부터, `react-native-in-app-review`, 능력 `storeReview`): 가입 2일 이상, 메시지 10개 이상 보내고 답장을 받아 본 사람에게 앱을 연 지 20초 뒤 한 번, 90일에 한 번(`src/server/store-review.ts`). 평가가 미국 1개, 한국 4개뿐이라 순위에 가장 크게 걸린다. iOS 빌드 전에 `pod install`(새 pod)이 필요하다.

- 2.6.3 (iOS 131, Android 124): iOS 사진 고르기 캐러셀·순서 바꾸기 띠, 좋아요 알림을 누르면 게시물 열기. 2026-12-07에 두 스토어 같은 날 반영: iOS는 새 버전 기록을 만들어 `ios-appstore-sync-metadata`로 릴리스 노트를 올리고 심사 제출, Play는 124를 내부 트랙 뒤 프로덕션에 올림(Android 노트에는 iOS 전용인 갤러리 항목을 뺌). 업로드 때 경고: 2027년 4월부터 iOS 27 SDK(Xcode 27) 필요. 다음 버전은 iOS 132 이상(2.6.3 재빌드 시), Android 125 이상.

- 2.6.2 (iOS 130, Android 123): 네이티브 문구 15개 언어(권한 안내·알림·화면 번역 종료 문구), Android 설치 경로 기록(#889). 2026-12-02에 두 스토어 같은 날 반영: iOS는 새 버전 기록을 만들어 `ios-appstore-sync-metadata`로 릴리스 노트와 부제를 올리고 심사 제출, Play는 `google-play-console-sync.mjs --skip-images --skip-details --languages ko` 뒤 123을 프로덕션에 올림. 다음 버전은 iOS 131 이상(2.6.2 재빌드 시), Android 124 이상.
  - 함께 나간 스토어 문구(2026-12-01 사장님 결정): App Store 부제 한국어 `실시간 통번역, 보이스톡, SNS`, 일본어 `リアルタイム通訳・ボイストーク・SNS`, 영어 `Live translate, voice, social`. 영어는 원래 정한 `Live translation, voice, social`이 31자라 App Store 한도(30자)에 걸려 거절돼서 줄였다. Play 한국어 간단한 설명: `실시간 통번역, 보이스톡, SNS. 외국인 친구와 각자 내 언어로 대화해요.`

- 2.6.0 (iOS 128, Android 121): 글쓰기 갤러리(iOS)·1시간/자기소개/1:1 보이스톡 글. 2026-11-29에 두 스토어 같은 날 반영: iOS는 새 버전 기록을 만들어 `ios-appstore-sync-metadata`와 `scripts/ios-appstore-upload.sh`(2번 슬라이드 탐색 탭 사람 카드, 9장)를 올리고 심사 제출, Play는 `google-play-console-sync.mjs --skip-details`(8장) 뒤 121을 프로덕션에 올림. Play는 사진·동영상 권한(READ_MEDIA_*)이 있으면 커밋을 403으로 막으니 Android는 시스템 사진 선택 화면만 쓴다. 아래 대기 항목(같은 날 업로드, 리포지셔닝 문구, 보이스톡 슬라이드)도 이때 함께 나갔다. 다음 버전은 iOS 129 이상(2.6.0 재빌드 시), Android 122 이상.
  - 함께 나간 옛 대기 항목:
    - **두 스토어를 같은 날 올린다** (2026-11-21, 사장님 결정): Play는 언제든 올릴 수 있지만, 두 스토어가 다른 말을 하지 않도록 다음 iOS 버전을 제출하는 날 `ios-appstore-sync-metadata`와 `google-play-console-sync.mjs`를 같이 돌린다.
      - 함께 들어간 것(2026-11-21): 러시아어 제목 "HashChat: дружи с корейцами"(두 스토어), 영어 키워드에 `captions`, 아직 없는 기능을 광고하던 `07-women` 스크린샷을 두 스토어 `upload-held/`로 빼고 나머지 번호를 당김, Play 피처 그래픽에 브랜드 문구("Make Korean friends, even before your Korean is good").
      - Play 홍보 영상 칸(`storeListing.video`): 안드로이드 기기 오디오 데모(cqg7txhMUHE, 백그라운드 마이크 심사용 화면 녹화. 심사용 칸 `foregroundServiceDisclosureVideoUrl`에는 그대로 둔다) 대신 애니메이션 루프탑 바 데이트 쇼츠(aRdHSUisSKM "she only speaks Korean, he only speaks English", 한국 여성 × 미국 남성, `~/Downloads/hashchat-batch-1119/05_dinner_KR-woman_US-man.mp4`)로 바꿨다. 2026-11-21에 사장님 선택으로 HashChat 유튜브 채널에 공개 게시(AI 사용 표시 켬, 아동용 아님).
      - iOS 마케팅 URL은 `https://minglelabs.app`. AdMob이 iOS 앱을 확인하는 app-ads.txt를 2026-11-21에 그 사이트(`NamHyeongKeol/minglelabs`)에 올렸다.

    - 한국인-외국인 교류·언어교환 리포지셔닝(`docs/positioning-korean-friends.md`): 15개 언어 제목·부제·홍보 문구·설명·키워드와 스크린샷 8장을 새로 만들었다. 다음 iOS 버전 제출 때 `ios-appstore-sync-metadata`와 `scripts/ios-appstore-upload.sh`로 올리고, Play는 `google-play-console-sync.mjs`로 올린다. 옛 검색어(해시챗·밍글·번역기·동시통역, 영어 `translator,easiest,global,hangout,mingle`)는 키워드와 설명 끝 문단에 남겨 두었다. 키워드는 지금 계약 테스트처럼 글자 수 100으로 맞췄다(한·중·일 등은 100바이트를 넘지만 지금 스토어에 나간 값과 같은 방식).

    - 보이스톡(#377, 2.5.0): 3번 슬라이드(`03-voice`)의 통화 패널을 앱과 같은 아이콘 버튼 4개(마이크·통역·읽어 주기·나가기)로 다시 그렸고, 한국어 부제는 `실시간 통역 언어교환 톡·통화`, 일본어 부제는 `リアルタイム通訳で言語交換・通話`로 바꿨다. 리포지셔닝 문구와 함께 2.5.0 제출 때 올린다.

- 2.5.0 (iOS 127, Android 120): 보이스톡, 해시러시, 사진 회전·뒤집기(#377, #594). 2026-11-19에 iOS는 심사 대기 중이던 2.4.3 제출을 취소하고 그 버전을 2.5.0으로 바꿔 릴리스 노트를 `ios-appstore-sync-metadata`로 올린 뒤 제출, Android는 프로덕션 제출. 2.5.0 테스트 빌드가 iOS 122~126, Android 114~119(2.4.3은 117)를 썼으니 다음 버전은 iOS 128 이상(2.5.0 재빌드 시), Android 121 이상.

- 2.4.3 (iOS 122, Android 117): 번역 음성 스트리밍 재생(Soniox 기본), 안드로이드 음성 인식 입력 변경(#585). Play versionCode 114~116은 출시 전 2.5.0 빌드가 이미 써서 117을 씀. 2.5.0은 이제 Android 118 이상, iOS 123 이상을 써야 한다.

- 2.4.2 (iOS 121, Android 113): 공유 시트에 대화 추천(#554). 2026-11-16에 iOS는 릴리스 노트를 `ios-appstore-sync-metadata`로 올려 심사 제출, Android는 프로덕션 제출(#558). Play versionCode 110~112는 출시 전 2.5.0 빌드(`feat/voicetalk-windows-livekit-mvp`)가 이미 써서 113을 씀. 2.5.0은 Android 114 이상, iOS 122 이상을 써야 한다.

- 초대 링크 앱 열기: 2.4.0이 App Store에 나간 뒤 2026-11-15에 Railway prod에 `IOS_INVITE_UNIVERSAL_LINKS=1`을 넣음. AASA에 `/i/*`가 들어간 것을 확인함. 같은 날 `IOS_CLIENT_LATEST_VERSION`도 2.3.4에서 2.4.0으로 올림. 2.4.1이 출시되면 2.4.1로 올린다.
- iOS 2.4.1 (120): 이어폰을 껴도 폰 마이크로 듣기, 이어폰을 꽂거나 빼도 STT 유지. 릴리스 노트를 `ios-appstore-sync-metadata`로 올리고 2026-11-15에 심사 제출함(#550).
- 통번역 메신저 리포지셔닝: Play는 2026-11-12에 문구·스크린샷 업로드(#498). iOS 2.4.0 (119)에 앱 이름·부제·키워드·설명·릴리스 노트(`ios-appstore-sync-metadata`)와 스크린샷(`scripts/ios-appstore-upload.sh`)을 올려 2026-11-12 심사 제출. Android 2.4.0 (109) 프로덕션 제출.
  - 옛 검색어 유지: 한국어·일본어 키워드에서 뺀 `global,hangout,mingle`은 영어 키워드에 남아 있다(영어 전용 키워드가 한국·일본 스토어 검색에 잡히는 것을 2026-11-11에 확인). 옛 제목의 `easiest`, `translator`는 영어 제목·부제에 있고, 자리가 되는 언어(es, fr, it, pt, hi, th, vi)는 키워드에도 넣었다. de, ar, ru는 자리가 없어 영어 페이지에 의존한다.
- iOS 2.3.3: 현지 문자 검색 키워드(해시챗 등)를 `ios-appstore-sync-metadata`로 올려 제출함(2026-11-07, minglelabs/mingle#467). Play는 2026-11-04에 반영.
