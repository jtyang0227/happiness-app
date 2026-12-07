# 모바일 앱 스토어 등록·업데이트 안내 (2026-12-07)

> Happiness 모바일 앱(`mobile/`, Expo SDK 58)을 App Store·Google Play에 올리고, 올린 뒤에는 화면·기능 변경을
> **EAS Update**로 심사 없이 바로 내려보내기 위한 문서. 저장소 쪽 준비는 끝났고, 계정 주인만 할 수 있는 일은 2절에 모았다.
> 이전 점검 기록: `PLANNING_app-store-review.md`(심사 대응), `PLANNING_expo-sdk-upgrade.md`(SDK 58).

## 1. 저장소에 해 둔 것

| 항목 | 내용 |
|---|---|
| `mobile/eas.json` | 빌드 프로필 `preview`(내부 배포, Android는 APK — 실기기 확인용) / `production`(스토어용, 빌드 번호 자동 증가). 채널 이름 = 프로필 이름. 버전 번호는 EAS 서버가 관리(`appVersionSource: remote`) — 그래서 `app.json`의 `buildNumber`·`versionCode`는 지웠다 |
| EAS Update | `expo-updates` 설치, `runtimeVersion: { policy: "appVersion" }`, 앱을 열 때마다 새 업데이트 확인(`checkAutomatically: ON_LOAD`, 기다리지 않고 다음 실행 때 적용) |
| 서버 주소 | 배포 빌드가 옛 주소 `api.happiness.io.kr`(Railway 404)을 부르던 것 → `EXPO_PUBLIC_API_ORIGIN`(eas.json) + 기본값 `https://happiness-api-ts.onrender.com`. 도메인을 옮기면 이 값만 바꿔 업데이트로 내려보내면 된다 |
| 공개 정책 페이지 | 웹 `apps/web/public/` — `https://happiness.io.kr/privacy.html`, `/terms.html`, `/delete-account.html`(앱 안 `LegalScreen` 문구와 같음). master에 반영되면 Vercel이 자동 배포 |
| 이미 되어 있던 것 | 번들 ID·패키지 `com.happiness.gallery`, 아이콘 1024(알파 없음)·적응형 아이콘·스플래시, 카메라·사진 권한 문구, 불필요 권한 차단, 회원 탈퇴, 신고·차단, 암호화 신고(`ITSAppUsesNonExemptEncryption: false`) |

## 2. 사용자가 할 일 (순서대로)

비밀번호·토큰은 채팅에 붙이지 말 것. 모두 각 사이트·터미널에서 직접 입력한다.

1. **계정 가입**
   - Apple Developer Program — developer.apple.com/programs (연 $99, 개인은 승인까지 1~2일)
   - Google Play Console — play.google.com/console (1회 $25). **2023-11 이후 만든 개인 계정은 출시 전 "테스터 12명 이상이 14일 연속 비공개 테스트" 조건이 있다** — 일정에 미리 넣을 것
   - Expo 계정 — expo.dev (무료. 무료 플랜: 한 달 빌드 일부 무료, 업데이트는 월 활성 사용자 1,000명까지)
2. **EAS 연결** (PC 터미널, Node 22.13 이상)
   ```bash
   npm install -g eas-cli
   cd happiness-app/mobile
   eas login
   eas init               # Expo 프로젝트 생성 → app.json에 extra.eas.projectId가 들어감
   eas update:configure   # app.json에 updates.url이 들어감
   ```
   바뀐 `app.json`을 커밋하거나, **프로젝트 ID(비밀값 아님)를 Claude에게 알려 주면** 대신 넣고 커밋한다.
3. **실기기 먼저 확인** (SDK 58 업그레이드는 아직 실기기 확인 전)
   ```bash
   eas build --profile preview --platform android   # 끝나면 QR/링크로 APK 설치
   eas build --profile preview --platform ios       # 기기 등록(eas device:create) 필요
   ```
   로그인 → 둘러보기 → 사진 올리기(카메라·사진첩) → 사진 상세 신고·차단 → 프로필 → 회원 탈퇴 화면까지 눌러 본다. 이상하면 Claude에게 증상을 알려 준다.
4. **스토어용 빌드·제출**
   ```bash
   eas build --profile production --platform all
   eas submit --profile production --platform ios       # App Store Connect 앱 레코드 자동 생성, 로그인은 Apple ID로
   eas submit --profile production --platform android   # 처음 한 번은 Play Console에서 앱을 만들고 AAB를 직접 올려야 할 수 있음
   ```
   Android 자동 제출에는 Google 서비스 계정 키(JSON)가 필요하다 — 파일은 저장소에 넣지 말고 `eas credentials`로 EAS에 올린다.
5. **스토어 등록 정보 입력** — 3절 초안을 그대로 붙여 넣는다. 심사용 데모 계정은 앱에서 새로 가입해 만들고, 그 이메일·비밀번호를 App Store Connect "앱 심사 정보"와 Play Console "앱 액세스"에만 적는다.
6. **지원 메일 확인** — `support@happiness.io.kr`이 실제로 받는지 테스트 메일로 확인(약관·정책·스토어 연락처가 모두 이 주소).

## 3. 스토어 등록 정보 초안

- **앱 이름**: Happiness — 사진작가 포트폴리오
- **부제(iOS, 30자)**: 포트폴리오·촬영 문의·출사 모임
- **짧은 설명(Play, 80자)**: 사진을 올리면 포트폴리오가 되고, 촬영 문의·예약·출사 모임까지 한 곳에서.
- **설명**
  ```
  Happiness는 사진작가를 위한 포트폴리오 앱입니다.

  • 사진을 고르면 바로 올라가고, 작업 단위로 묶어 내 포트폴리오 페이지가 만들어집니다.
  • 다른 작가의 사진과 작업을 둘러보고, 마음에 드는 사진은 보드에 모아 둡니다.
  • 촬영 문의와 예약, 약속, 납품을 한 화면에서 관리합니다.
  • 출사 모임을 만들거나 참여하고, 모임 사진을 함께 모아 봅니다.

  부적절한 콘텐츠는 신고할 수 있고, 원하지 않는 사용자는 차단할 수 있습니다.
  문의: support@happiness.io.kr
  ```
- **키워드(iOS, 100자)**: 사진,포트폴리오,사진작가,촬영,출사,모임,갤러리,스냅,예약,photographer
- **카테고리**: 사진 및 비디오(보조: 소셜 네트워킹) / Play: 사진
- **연령 등급**: 사용자 생성 콘텐츠가 있으므로 설문에서 "사용자 간 상호작용·UGC 있음" 선택 → 보통 iOS 12+ / Play 만 12세 이상 안팎
- **URL**: 개인정보처리방침 `https://happiness.io.kr/privacy.html`, 지원 `https://happiness.io.kr/terms.html`(또는 메일), 계정 삭제(Play) `https://happiness.io.kr/delete-account.html`
- **App Privacy / 데이터 안전** (모바일 앱은 분석 SDK 없음, 추적 없음)
  | 항목 | 수집 | 사용자와 연결 | 목적 |
  |---|---|---|---|
  | 이메일·이름 | 예 | 예 | 앱 기능(계정) |
  | 전화번호 | 예(선택) | 예 | 앱 기능 |
  | 사진·기타 사용자 콘텐츠(댓글 등) | 예 | 예 | 앱 기능 |
  | 기기 ID(로그인 기기 관리) | 예 | 예 | 앱 기능 |
  | 위치·연락처·사용 기록·광고 ID | 아니요 | — | — |
  전송 중 암호화: 예(HTTPS). 삭제 요청 가능: 예(앱 안 + 웹 페이지).

### 스크린샷 목록 (각 기기 3~10장)
iOS 6.9"(1320×2868 또는 6.7" 1290×2796) 필수, iPad 13"(2064×2752)은 `supportsTablet: true`라 필요. Play는 휴대전화 2장 이상 + 피처 그래픽 1024×500.
1. 둘러보기 — 사진 벽 2. 사진 상세 3. 내 작업(시리즈) 4. 사진 올리기 5. 업무 — 예약·문의 6. 출사 모임 상세 7. 프로필·포트폴리오
실기기 preview 빌드에서 캡처하는 게 가장 빠르다(시뮬레이터 캡처도 가능).

## 4. 올린 뒤 바꾸는 법

| 바꾸는 것 | 방법 | 심사 |
|---|---|---|
| 화면·문구·JS 로직·서버 주소 | `cd mobile && eas update --channel production --message "무엇을 바꿨는지"` | 없음. 사용자가 앱을 다시 열면(한 번 더 열면 확실히) 반영 |
| 네이티브 모듈 추가, Expo SDK 업그레이드, 권한·아이콘·앱 이름·스플래시 | `app.json`의 `version` 올림(예: 1.0.0 → 1.1.0) → `eas build --profile production` → `eas submit` | 필요 |
| 서버(API)·웹 | 지금처럼 배포 | 스토어와 무관 |

- `runtimeVersion`이 앱 버전(`version`)을 따르므로, 버전을 올린 새 빌드에는 예전 버전용 업데이트가 내려가지 않는다(네이티브가 달라 깨지는 것 방지). 네이티브를 바꿨는데 버전을 안 올리면 업데이트가 옛 빌드에 내려가 앱이 꺼질 수 있다 — **네이티브 변경 = 버전 올리기** 규칙을 지킬 것.
- 먼저 `eas update --channel preview`로 내부 빌드에서 확인하고 production에 내보내는 것을 권장. 문제가 생기면 `eas update:rollback`.
- `eas update`는 eas.json의 빌드 env를 읽지 않는다 — 서버 주소는 `config.ts`의 기본값이 쓰이므로, 주소를 바꿀 땐 기본값도 함께 바꾼다.
- 애플 정책상 업데이트로 앱의 핵심 용도를 바꾸면 안 된다(가이드라인 3.3.1/4.7 계열). 기능 추가·수정은 괜찮다.

## 5. 주의
- 운영 API는 Render 무료 플랜이라 오래 쉬면 첫 요청이 수십 초 걸릴 수 있다(keepalive가 10분마다 깨움). 심사 기간에 keepalive가 돌고 있는지 확인.
- 계정 삭제 페이지의 "메일 요청 7일 안 처리"는 운영 약속이다 — 메일이 오면 어드민에서 회원을 삭제한다.
