//! 핀 — 할 일별 순서. 한 화면에서 하는 일이 여럿이라(설정 = 비밀번호·주소·템플릿·탈퇴)
//! 안내 표(`happy_guide.rs` `GUIDE`)의 한 문장으로는 어디를 누를지 다 말할 수 없어 따로 둔다.
//!
//! 규칙: 단추·칸 이름은 작은따옴표로 적고 웹 화면에 보이는 글자 그대로 쓴다. `src`에는 그 이름이 있는
//! 웹 파일(`apps/web/src` 아래)을 적는다 — 시험이 파일을 읽어, 단추 이름이 바뀌거나 다른 화면으로 옮겨 가면 실패한다.

use super::happy_guide::{plain, word_in};

pub(crate) struct Task {
    /// 안내 표(`GUIDE`)의 id
    pub guide: &'static str,
    pub name: &'static str,
    pub words: &'static [&'static str],
    pub steps: &'static [&'static str],
    /// 단추 이름이 실제로 있는 웹 파일(시험용)
    #[cfg_attr(not(test), allow(dead_code))]
    pub src: &'static [&'static str],
}

macro_rules! t {
    ($guide:literal, $name:literal, [$($w:literal),* $(,)?], [$($s:literal),* $(,)?], [$($f:literal),* $(,)?]) => {
        Task { guide: $guide, name: $name, words: &[$($w),*], steps: &[$($s),*], src: &[$($f),*] }
    };
}

pub(crate) const TASKS: &[Task] = &[
    // ── 사진 ─────────────────────────────────────
    t!("upload", "사진 올리기", ["올리", "올려", "올릴", "업로드", "등록", "추가", "넣고", "넣는"],
       ["PC는 오른쪽 위 '올리기', 휴대폰은 아래 가운데 ＋를 눌러요.",
        "사진을 골라요. 여러 장을 한 번에 골라도 돼요.",
        "바로 올라가요. 아래 알림의 '올린 사진 보기'로 확인해요.",
        "잘못 올렸으면 같은 알림에서 '되돌리기'를 눌러요."],
       ["components/layout/Header.tsx", "components/upload/UploadTray.tsx"]),
    t!("photo_detail", "사진 지우기", ["삭제", "지우", "지워"],
       ["내 사진을 눌러 사진 상세를 열어요.",
        "내 이름 옆 '삭제'를 눌러요.",
        "확인 창에서 한 번 더 '삭제'를 눌러요. 지운 사진은 되돌릴 수 없어요."],
       ["pages/PhotoDetailPage.tsx"]),
    t!("photo_detail", "댓글 지우기", ["댓글 삭제", "댓글 지우", "댓글 지워"],
       ["댓글을 쓴 사진을 눌러 열어요.",
        "내가 쓴 댓글 아래 '삭제'를 눌러요.",
        "확인 창에서 한 번 더 '삭제'를 눌러요."],
       ["components/photo/CommentsSection.tsx"]),
    t!("photo_edit", "사진 가격 적기", ["가격", "판매", "팔고"],
       ["내 사진을 눌러 사진 상세를 열어요.",
        "내 이름 옆 '수정'을 눌러요.",
        "'판매 정보'에 가격을 적고 '저장'을 눌러요."],
       ["pages/PhotoDetailPage.tsx", "pages/PhotoEditPage.tsx"]),
    t!("photo_edit", "사진 제목·설명 고치기", ["제목", "설명", "사진 수정", "장르"],
       ["내 사진을 눌러 사진 상세를 열어요.",
        "내 이름 옆 '수정'을 눌러요.",
        "제목·설명·장르를 고치고 '저장'을 눌러요."],
       ["pages/PhotoDetailPage.tsx", "pages/PhotoEditPage.tsx"]),
    t!("reports", "사진 신고하기", ["신고", "도용", "불쾌", "저작권"],
       ["신고할 사진을 눌러 열어요.",
        "'이 사진 신고하기'를 눌러요. 사진 상세 화면이면 ⋯(더 보기) › '신고하기'예요.",
        "이유를 고르고 '신고하기'를 눌러요. 처리 결과는 이 답 아래 단추로 봐요."],
       ["components/photo/PhotoModal.tsx", "pages/PhotoDetailPage.tsx", "components/photo/ReportModal.tsx"]),
    t!("saved", "보드 링크로 공유하기", ["보드 공유", "보드 링크", "보드 보내"],
       ["프로필 › '저장' 탭에서 보드를 열어요.",
        "'공유 링크 만들기'를 눌러요.",
        "'복사'를 눌러 주소를 보내요. '링크 끄기'를 누르면 그 주소는 더 열리지 않아요."],
       ["pages/ProfilePage.tsx", "pages/MoodboardPage.tsx"]),
    t!("saved", "사진을 보드에 담기", ["담기", "담는", "담고", "모아", "보드 만들"],
       ["마음에 드는 사진을 눌러 열어요.",
        "'보드에'를 눌러요. 사진 상세 화면이면 ⋯(더 보기) › '보드에 담기'예요.",
        "보드를 고르거나 '새 보드 만들고 담기'를 눌러요.",
        "담은 사진은 프로필 › '저장' 탭에 있어요."],
       ["components/photo/PhotoModal.tsx", "pages/PhotoDetailPage.tsx", "components/moodboard/BoardPickerModal.tsx", "pages/ProfilePage.tsx"]),
    // ── 내 작업·포트폴리오 ─────────────────────────
    t!("series", "작업 만들기", ["만들", "만드", "묶어", "묶는", "묶기", "묶고"],
       ["'내 작업'을 열고 '+ 새 작업'을 눌러요.",
        "제목을 적고 '만들기'를 눌러요.",
        "만든 작업의 '사진 관리'를 누르고 넣을 사진을 골라요.",
        "'완료'를 누르면 끝이에요."],
       ["pages/SeriesPage.tsx"]),
    t!("series", "대표 작업 정하기", ["대표"],
       ["'내 작업'을 열어요.",
        "맨 앞에 보일 작업에서 '대표로'를 눌러요. 초안에는 이 단추가 없어요."],
       ["pages/SeriesPage.tsx"]),
    t!("series", "작업을 초안으로 두기", ["초안", "숨기", "비공개"],
       ["'내 작업'을 열고 그 작업의 '수정'을 눌러요.",
        "'초안으로 두기'를 켜요.",
        "'수정 완료'를 눌러요. 초안은 나만 볼 수 있어요."],
       ["pages/SeriesPage.tsx"]),
    t!("portfolio", "내 포트폴리오 주소 보내기", ["주소", "링크", "보내", "공유"],
       ["PC는 오른쪽 위 내 사진 › '내 포트폴리오 보기'를 눌러요.",
        "휴대폰은 이 답 아래 단추로 열어요.",
        "브라우저 주소를 복사해 보내요. 로그인하지 않은 사람도 볼 수 있어요."],
       ["components/layout/Header.tsx"]),
    t!("portfolio_builder", "포트폴리오 디자인 바꾸기", ["디자인", "꾸미", "템플릿", "레이아웃", "블록"],
       ["프로필 오른쪽 위 톱니를 눌러 설정을 열어요.",
        "'포트폴리오 템플릿'에서 마음에 드는 것을 고르고 '템플릿 저장'을 눌러요.",
        "직접 쌓으려면 '직접 구성'을 고르고 '구성 편집하기'를 눌러요.",
        "'블록 추가'로 채우고 '저장하고 공개'를 눌러요."],
       ["pages/ProfilePage.tsx", "pages/PortfolioBuilderPage.tsx"]),
    t!("slideshow", "슬라이드쇼를 홈페이지에 넣기", ["넣", "임베드", "코드"],
       ["PC에서 이 답 아래 단추로 슬라이드쇼를 열어요. 휴대폰에는 이 단추가 없어요.",
        "위쪽 '임베드'를 눌러요.",
        "크기를 고르고 '코드 복사'를 눌러 홈페이지에 붙여요."],
       ["pages/PortfolioSlideshowPage.tsx", "components/portfolio/EmbedCodeModal.tsx"]),
    // ── 설정·계정 ─────────────────────────────────
    t!("settings", "프로필 사진 바꾸기", ["프로필 사진", "아바타", "커버"],
       ["프로필을 열어요.",
        "맨 위 내 얼굴 사진이나 커버 사진을 바로 눌러요.",
        "새 사진을 고르면 바뀌어요."],
       []),
    t!("settings", "비밀번호 바꾸기", ["비밀번호"],
       ["프로필 오른쪽 위 톱니를 눌러 설정을 열어요.",
        "'비밀번호 변경'까지 내려가요.",
        "지금 비밀번호와 새 비밀번호를 적고 바꿔요. 다른 기기는 로그아웃돼요."],
       ["pages/ProfilePage.tsx"]),
    t!("settings", "소개·지역·주소 이름 바꾸기", ["소개", "지역", "주소 이름", "전문 분야", "프로필 수정", "프로필 바꾸"],
       ["프로필 오른쪽 위 톱니를 눌러 설정을 열어요.",
        "소개·'활동 지역'·'포트폴리오 주소'를 고쳐요.",
        "'프로필 저장'을 눌러요."],
       ["pages/ProfilePage.tsx"]),
    t!("settings", "계정 삭제하기", ["탈퇴", "계정 삭제", "계정 없애"],
       ["프로필 오른쪽 위 톱니를 눌러 설정을 열어요.",
        "맨 아래 '계정 삭제'를 눌러요.",
        "가입한 이메일을 적고 '삭제 확인'을 눌러요. 되돌릴 수 없어요."],
       ["pages/ProfilePage.tsx"]),
    t!("find_account", "비밀번호 다시 정하기", ["비밀번호", "재설정", "잠겼"],
       ["로그인 화면에서 '비밀번호 찾기'를 눌러요.",
        "가입한 이메일을 적고 '재설정 메일 받기'를 눌러요.",
        "메일 속 링크를 30분 안에 눌러 새 비밀번호를 정해요."],
       ["pages/LoginPage.tsx", "pages/FindAccountPage.tsx"]),
    t!("find_account", "가입한 이메일 찾기", ["이메일", "아이디"],
       ["로그인 화면에서 '아이디 찾기'를 눌러요.",
        "이름과 휴대폰 번호를 적고 '아이디 찾기'를 눌러요.",
        "가려진 이메일이 나와요. 가입할 때 번호를 적지 않았으면 찾을 수 없어요."],
       ["pages/LoginPage.tsx", "pages/FindAccountPage.tsx"]),
    t!("settings", "로그아웃하기", ["로그아웃"],
       ["프로필 오른쪽 위 톱니를 눌러 설정을 열어요.",
        "맨 아래쪽 '로그아웃'을 눌러요. PC는 오른쪽 위 내 사진을 눌러도 나와요."],
       ["pages/ProfilePage.tsx", "components/layout/Header.tsx"]),
    t!("install", "홈 화면에 추가하기", ["설치", "홈 화면", "아이콘", "다운로드", "아이폰", "안드로이드", "앱 있"],
       ["아이폰은 사파리에서 공유 단추 › '홈 화면에 추가' › '추가'를 눌러요.",
        "안드로이드는 이 답 아래 단추로 열어 '홈 화면에 설치'를 눌러요.",
        "PC는 오른쪽 위 내 사진 › '앱으로 설치하기'를 눌러요."],
       ["pages/InstallPage.tsx", "components/layout/Header.tsx"]),
    // ── 업무 ────────────────────────────────────
    t!("inbox", "문의에 답장하기", ["답장", "초안", "답변"],
       ["업무 › '문의'에서 문의를 눌러 펼쳐요.",
        "'답장 준비'를 누르면 제가 초안을 써 둬요.",
        "고친 뒤 '복사'하거나 '메일 앱에서 보내기'를 눌러요."],
       ["components/workspace/WorkspaceTabs.tsx", "pages/InquiryInboxPage.tsx", "components/reply/ReplyDraftSheet.tsx"]),
    t!("bookings", "예약 받을 시간 정하기", ["예약 받", "가용", "시간", "예약 설정", "예약 가능"],
       ["업무 › '예약'에서 '가용 시간 설정'을 눌러요.",
        "'예약 가능 요일'과 '시간 슬롯'을 골라요.",
        "'저장'을 눌러요. 이제 손님이 내 포트폴리오에서 예약할 수 있어요."],
       ["components/workspace/WorkspaceTabs.tsx", "pages/BookingDashboard.tsx", "components/booking/AvailabilityModal.tsx"]),
    t!("bookings", "쉬는 날 막기", ["쉬는", "휴무", "안 받", "막고", "차단 날짜"],
       ["업무 › '예약'에서 '가용 시간 설정'을 눌러요.",
        "'차단 날짜'에 쉬는 날을 넣고 '추가'를 눌러요.",
        "'저장'을 눌러요."],
       ["components/workspace/WorkspaceTabs.tsx", "pages/BookingDashboard.tsx", "components/booking/AvailabilityModal.tsx"]),
    t!("bookings", "예약 확정·거절하기", ["확정", "거절", "예약 요청"],
       ["업무 › '예약'에서 요청을 찾아요.",
        "'확정'이나 '거절'을 눌러요.",
        "손님에게 보낼 글은 '답장 준비'에서 받아요."],
       ["components/workspace/WorkspaceTabs.tsx", "pages/BookingDashboard.tsx"]),
    t!("bookings", "예약 취소하기", ["취소"],
       ["업무 › '예약'에서 확정된 예약을 찾아요.",
        "'취소'를 눌러요.",
        "손님에게 알릴 글은 '답장 준비'에서 받아요."],
       ["components/workspace/WorkspaceTabs.tsx", "pages/BookingDashboard.tsx"]),
    t!("bookings", "계약금·잔금 적어 두기", ["계약금", "잔금", "미수금", "입금"],
       ["업무 › '예약'에서 확정된 예약을 열어요.",
        "'수금 현황'에서 계약금이나 잔금의 '미수령'을 누르면 받은 것으로 바뀌어요.",
        "아직 못 받은 예약은 위쪽 '미수금'에서 모아 봐요."],
       ["components/workspace/WorkspaceTabs.tsx", "pages/BookingDashboard.tsx", "components/booking/PaymentToggle.tsx"]),
    t!("calendar", "내 캘린더에 자동으로 넣기", ["구글", "내 캘린더", "자동으로", "애플", "구독", "연동", "동기화"],
       ["업무 › '일정'을 열고 아래 '캘린더 구독' 카드로 내려가요.",
        "'구독 주소 만들기'를 눌러요.",
        "'Google 캘린더에서 구독'이나 'Apple 캘린더에서 구독'을 눌러요."],
       ["components/workspace/WorkspaceTabs.tsx", "components/calendar/CalendarSubscribeCard.tsx"]),
    t!("meets", "약속 잡기", ["날짜 맞추", "약속 잡", "약속 만들", "새 약속"],
       ["업무 › '약속'에서 '새 약속'을 눌러요.",
        "상대를 이름으로 찾아 골라요.",
        "가능한 날짜와 장소를 고르고 메시지를 적어요.",
        "'약속 요청 보내기'를 눌러요."],
       ["components/workspace/WorkspaceTabs.tsx", "pages/MeetsPage.tsx", "components/meet/MeetRequestModal.tsx"]),
    t!("deliveries", "고객에게 사진 보내기", ["납품", "보정본", "보내", "전달", "비밀번호", "고르게", "셀렉"],
       ["업무 › '납품'에서 '새 납품 세트'를 눌러요.",
        "제목을 적고 사진을 골라요. 만료 기간과 비밀번호도 정할 수 있어요.",
        "'납품 링크 생성'을 눌러요.",
        "'링크 복사'를 눌러 고객에게 보내요."],
       ["components/workspace/WorkspaceTabs.tsx", "pages/DeliveriesPage.tsx", "components/delivery/DeliveryCreateModal.tsx"]),
    // ── 모임 ─────────────────────────────────────
    t!("gathering_new", "모임 만들기", ["만들", "만드", "열고", "여는", "모집"],
       ["'모임'에서 '+ 모임 만들기'를 눌러요.",
        "제목을 적고 'AI로 내용 채우기'를 누르면 소개와 준비물을 채워 줘요.",
        "날짜·장소·인원을 정하고 '모임 만들기'를 눌러요."],
       ["components/layout/navConfig.ts", "pages/GatheringsPage.tsx", "components/gathering/AiSuggestPanel.tsx", "pages/GatheringFormPage.tsx"]),
    t!("gatherings", "모임 참여하기", ["참여", "신청", "같이"],
       ["'모임'에서 가고 싶은 모임을 눌러요.",
        "'참여하기'를 눌러요.",
        "자리가 다 찼으면 대기자로 들어가고, 자리가 나면 알려 드려요."],
       ["components/layout/navConfig.ts", "pages/GatheringDetailPage.tsx"]),
    t!("gathering_detail", "모임 참여 취소하기", ["취소", "못 가", "못 갈"],
       ["'모임'에서 참여한 모임을 눌러요.",
        "'참여 취소'를 눌러요. 대기하던 분이 있으면 자리를 이어받아요."],
       ["components/layout/navConfig.ts", "pages/GatheringDetailPage.tsx"]),
    t!("gathering_manage", "모집 마감하기", ["마감"],
       ["내가 연 모임을 열고 '참여자 관리'를 눌러요.",
        "'모집 마감'을 눌러요.",
        "한 번 더 '마감'을 누르면 신청을 그만 받아요."],
       ["pages/GatheringDetailPage.tsx", "pages/GatheringManagePage.tsx"]),
    t!("gathering_manage", "신청한 사람 보기", ["누가", "대기자", "신청한", "참여한", "명단", "인원"],
       ["'모임'에서 내가 연 모임을 눌러요.",
        "'참여자 관리'를 누르면 참여자와 대기자가 나와요."],
       ["components/layout/navConfig.ts", "pages/GatheringDetailPage.tsx"]),
    t!("gathering_album", "지난 모임 사진 보기", ["앨범", "사진", "베스트"],
       ["'모임'에서 끝난 모임을 눌러요.",
        "'사진 앨범 보기'를 눌러요."],
       ["components/layout/navConfig.ts", "pages/GatheringDetailPage.tsx"]),
    t!("gathering_ticket", "예매 오픈 알림 받기", ["예매", "티켓", "오픈"],
       ["'모임'에서 공연·전시 모임을 눌러요.",
        "맨 위 예매 카드에서 '오픈 알림 받기'를 눌러요.",
        "'내 좌석 우선순위'에 앉고 싶은 자리를 적어 둬요. 예매는 직접 하셔야 해요."],
       ["components/layout/navConfig.ts", "components/gathering/TicketHeroCard.tsx"]),
];

/// 고른 화면에서 회원이 하려는 일 — 부르는 말이 가장 길게 맞는 것. 맞는 말이 없으면 None(화면 설명으로 답한다)
pub(crate) fn task_for(guide: &str, text: &str) -> Option<&'static Task> {
    let t = plain(text);
    let mut best: Option<(usize, &Task)> = None;
    for task in TASKS.iter().filter(|x| x.guide == guide) {
        let s: usize = task.words.iter().filter(|w| word_in(&t, w)).map(|w| w.chars().count()).sum();
        if s > 0 && best.is_none_or(|(b, _)| s > b) {
            best = Some((s, task));
        }
    }
    best.map(|x| x.1)
}

/// AI에게 줄 순서 — id|할 일|단계( / 로 이음)
pub(crate) fn brief() -> String {
    TASKS.iter().map(|t| format!("{}|{}|{}", t.guide, t.name, t.steps.join(" / "))).collect::<Vec<_>>().join("\n")
}

#[cfg(test)]
mod tests {
    use super::super::happy_guide::{GUIDE, by_id, match_guide};
    use super::*;
    use std::path::{Path, PathBuf};

    fn web() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../web/src")
    }

    /// 화면에 안 보이는 주석 줄은 뺀 소스
    fn source(path: &Path) -> String {
        std::fs::read_to_string(path)
            .unwrap_or_else(|e| panic!("{}: {e}", path.display()))
            .lines()
            .filter(|l| !["//", "*", "/*", "{/*", "#"].iter().any(|c| l.trim_start().starts_with(c)))
            .collect::<Vec<_>>()
            .join("\n")
    }

    fn collect(dir: &Path, ext: &[&str], out: &mut String) {
        for e in std::fs::read_dir(dir).unwrap().flatten() {
            let p = e.path();
            let name = e.file_name().to_string_lossy().to_string();
            if p.is_dir() {
                collect(&p, ext, out);
            } else if ext.iter().any(|x| name.ends_with(x)) && !name.contains(".test.") {
                out.push_str(&source(&p));
            }
        }
    }

    /// 작은따옴표 안의 단추·칸 이름
    fn labels(text: &str) -> Vec<&str> {
        text.split('\'').skip(1).step_by(2).collect()
    }

    /// 단추 이름이 바뀌거나 다른 화면으로 옮겨 가면 여기서 걸린다 — 안내도 같이 고친다
    #[test]
    fn step_labels_are_on_the_screen() {
        for t in TASKS {
            let src: String = t.src.iter().map(|f| source(&web().join(f))).collect();
            // 어느 화면에서나 보이는 메뉴 이름
            let menu = source(&web().join("components/layout/navConfig.ts"));
            for s in t.steps {
                assert!(s.matches('\'').count() % 2 == 0, "따옴표 짝: {s}");
                for l in labels(s) {
                    assert!(src.contains(l) || menu.contains(&format!("'{l}'")), "'{l}'이(가) 화면에 없음 — {} / {s}", t.name);
                }
            }
        }
    }

    /// 안내 표의 한 문장에 적힌 단추 이름도 웹(전시장은 Godot) 어딘가에 있어야 한다
    #[test]
    fn guide_labels_exist() {
        // 단추가 아니라 회원이 할 말의 예
        const SAYINGS: [&str; 2] = ["다음 주 토요일 바다 출사 6명", "인스타 글 써줘"];
        let mut all = String::new();
        collect(&web(), &[".ts", ".tsx"], &mut all);
        collect(&web().join("../../gallery/scripts"), &[".gd"], &mut all);
        for g in GUIDE {
            for l in labels(g.does).into_iter().chain(labels(g.how)) {
                assert!(SAYINGS.contains(&l) || all.contains(l), "'{l}'이(가) 화면에 없음 — {}", g.id);
            }
        }
    }

    #[test]
    fn tasks_are_short_and_belong_to_a_screen() {
        for (i, t) in TASKS.iter().enumerate() {
            assert!(by_id(t.guide).is_some(), "없는 화면: {}", t.guide);
            assert!((2..=4).contains(&t.steps.len()), "단계 수: {}", t.name);
            assert!(t.steps.iter().all(|s| s.chars().count() <= 80), "80자 넘음: {}", t.name);
            assert!(!t.words.is_empty(), "부르는 말 없음: {}", t.name);
            assert!(TASKS[..i].iter().all(|x| x.name != t.name), "이름 겹침: {}", t.name);
        }
    }

    #[test]
    fn picks_the_task_asked_for() {
        for (q, want) in [
            ("사진 어떻게 올려?", "사진 올리기"),
            ("방금 올린 사진 지우고 싶어", "사진 지우기"),
            ("댓글 삭제하고 싶어", "댓글 지우기"),
            ("사진에 가격 붙이고 싶어", "사진 가격 적기"),
            ("올린 사진 설명 다시 쓰고 싶어", "사진 제목·설명 고치기"),
            ("시리즈는 어떻게 만들어?", "작업 만들기"),
            ("새 작업 만드는 방법", "작업 만들기"),
            ("모임 만드는 법 알려줘", "모임 만들기"),
            ("대표 작업 정하는 법", "대표 작업 정하기"),
            ("프로필 사진 어떻게 바꿔?", "프로필 사진 바꾸기"),
            ("비번 변경", "비밀번호 바꾸기"),
            ("비밀번호 까먹었어", "비밀번호 다시 정하기"),
            ("가입한 이메일이 기억 안 나", "가입한 이메일 찾기"),
            ("계정 없애고 싶어", "계정 삭제하기"),
            ("무드보드 공유하는 법", "보드 링크로 공유하기"),
            ("문의에 답장하는 법", "문의에 답장하기"),
            ("예약 받는 법 알려줘", "예약 받을 시간 정하기"),
            ("쉬는 날은 예약 안 받고 싶어", "쉬는 날 막기"),
            ("촬영 예약 확정은 어떻게 해?", "예약 확정·거절하기"),
            ("계약금 받았는지 어디에 적어?", "계약금·잔금 적어 두기"),
            ("구글 캘린더에 넣고 싶어", "내 캘린더에 자동으로 넣기"),
            ("납품 링크에 비밀번호 걸 수 있어?", "고객에게 사진 보내기"),
            ("모임 만들고 싶은데 어디서 해?", "모임 만들기"),
            ("참여 취소하고 싶어", "모임 참여 취소하기"),
            ("모집 마감하는 법", "모집 마감하기"),
            ("대기자 명단 보기", "신청한 사람 보기"),
        ] {
            let g = match_guide(q).first().map_or("", |g| g.id);
            assert_eq!(task_for(g, q).map(|t| t.name), Some(want), "{q} → {g}");
        }
        // 할 일 이름을 그대로 물으면 그 순서가 나와야 한다
        let missed: Vec<String> = TASKS.iter().filter_map(|t| {
            let g = match_guide(t.name).first().map_or("", |g| g.id);
            let got = task_for(g, t.name).map_or("없음", |x| x.name);
            (got != t.name).then(|| format!("{} → {g} / {got}", t.name))
        }).collect();
        assert!(missed.is_empty(), "{missed:#?}");
        assert!(task_for("photo_detail", "사진 상세가 뭐야").is_none(), "하려는 일이 없으면 화면 설명으로");
    }
}
