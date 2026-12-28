//! 핀 길잡이 — 앱 전체를 안내하고 돕는 핀의 한 입구(2026-12-24 사용자 "핀은 앱을 가이드·서포트하는 역할로",
//! "대화를 시작하면 AI 비서한테 요청이 가는 거야", "학습(메모리)·스킬이 있어야 하지 않나" → `PROMPT_happy-app-guide.md`).
//!
//! 세 가지로 나눈다.
//! - 지식: 아래 `GUIDE` 표(화면 이름·주소·하는 일·찾는 법·부르는 말). 핀은 이 표 안에서만 답하고 링크도 표의 주소만 준다.
//!   화면을 바꾸면 이 표도 같이 고친다 — 테스트가 웹 `App.tsx`의 경로와 대조한다.
//!   한 화면에서 하는 일이 여럿이면 할 일별 순서는 `happy_steps.rs`에 둔다(단추 이름을 웹 소스와 대조하는 시험이 있다).
//! - 스킬: 길 안내(GUIDE)·지금 화면 설명(SCREEN)·다음 할 일(NEXT)·막혔을 때(ERROR)·모임 일 맡기기(AGENT → `happy_chat::answer`).
//!   규칙이 먼저 고르고, 규칙이 못 읽은 말만 AI(Gemini)가 표의 id·문장만 고른다(`normalize_guide`로 다시 거른다).
//! - 기억: 지금은 내 기록(새 문의·예약 요청·대기 약속·다음 출사·사진 수)을 읽기만 한다(새 표 없음). 대화는 저장하지 않는다(웹 sessionStorage).
//!
//! AI에게 보내는 것: 표 요약, 지금 화면 id, 연락처를 가린 회원 말. 이름·기록 숫자·지난 대화는 보내지 않는다.

use axum::Router;
use axum::extract::{Request, State};
use axum::response::Response;
use axum::routing::post;
use chrono::Duration;
use serde_json::{Value, json};

use super::gathering_agent::{clean, has_count};
use super::gathering_helper::{self as helper, kst_label, slice};
use super::happy_chat::{self, Intent, classify, has_when};
use super::{db, happy_steps, ip_of, reply, split};
use crate::AppState;
use crate::ai;
use crate::auth;
use crate::error::{AppError, AppResult};
use crate::java;
use crate::response::json_response;
use crate::time::wall_clock_now;

pub fn router() -> Router<AppState> {
    Router::new().route("/api/happy/chat", post(chat))
}

/// 앱 안내 표 한 줄
#[derive(Debug)]
pub(crate) struct Guide {
    pub id: &'static str,
    pub name: &'static str,
    /// 누르면 갈 주소. `{me}`는 내 포트폴리오 주소 이름으로 바꾼다. ""이면 링크 없음(사진 상세처럼 어떤 것을 골라야 열리는 화면)
    pub path: &'static str,
    /// 웹 `App.tsx`(또는 `app/`)의 경로 모양 — 지금 화면을 알아보는 데 쓴다
    pub pattern: &'static str,
    pub does: &'static str,
    pub how: &'static str,
    pub words: &'static [&'static str],
    pub auth: bool,
}

macro_rules! g {
    ($id:literal, $name:literal, $path:literal, $pattern:literal, $auth:literal, $does:literal, $how:literal, [$($w:literal),* $(,)?]) => {
        Guide { id: $id, name: $name, path: $path, pattern: $pattern, auth: $auth, does: $does, how: $how, words: &[$($w),*] }
    };
}

pub(crate) const GUIDE: &[Guide] = &[
    // ── 둘러보기·전시 ─────────────────────────────
    g!("explore", "둘러보기", "/explore", "/explore", false,
       "다른 작가의 출사·전시·사진·작업을 훑어봐요. 로그인하면 맨 위에 지금 할 일 카드가 보여요.",
       "PC는 위 메뉴 '둘러보기', 휴대폰은 아래 첫 번째 탭이에요.",
       ["둘러보기", "탐색", "구경", "홈", "첫 화면", "메인"]),
    g!("explore_photos", "사진 둘러보기", "/explore?tab=photos", "/explore", false,
       "모든 공개 사진을 검색하고 장르·결(분위기)·정렬로 골라 봐요.",
       "둘러보기 맨 위 막대에서 '사진'을 눌러요. 검색창에 제목·설명 낱말을 넣으면 돼요.",
       ["사진 검색", "검색", "장르", "남의 사진", "사진 찾", "인기 사진", "남의 작품", "작품 찾", "정렬", "사진만", "골라 보"]),
    g!("explore_works", "작업 둘러보기", "/explore?tab=works", "/explore", false,
       "작가들의 작업(사진 묶음)을 촬영 유형·지역으로 골라 보고, 예약 받는 작가를 찾아요.",
       "둘러보기 맨 위 막대에서 '작업'을 눌러요.",
       ["작가 찾", "작업 둘러", "촬영 작가", "웨딩", "프로필 촬영", "예약 받는"]),
    g!("explore_exhibitions", "전시", "/explore?tab=exhibitions", "/explore", false,
       "걸어서 보는 전시방과 작가 전시를 로그인 없이 봐요.",
       "둘러보기 맨 위 막대에서 '전시'를 눌러요.",
       ["전시", "전시방", "모네", "후지산", "비 전시", "걸어서 보는"]),
    g!("show", "사진 벽(첫 화면 전시)", "/", "/", false,
       "화면 가득 사진이 걸린 벽이에요. 손으로 쓸면 다음 사진으로 넘어가요.",
       "happiness.io.kr 주소로 들어오면 바로 열려요. 아래 단추로 둘러보기로 가요.",
       ["사진 벽", "전시 모드", "첫 화면 전시"]),
    g!("hall", "걸어 다니는 전시장", "/exhibitions/hall", "/exhibitions/hall", false,
       "노들섬 전시장처럼 걸어 다니며 보고, 내 사진을 걸어 전시를 꾸며요. 로그인하면 저장하고 공개할 수 있어요.",
       "둘러보기 '전시' 제목 옆 작은 전시장 아이콘, 또는 내 작업 '+ 새 작업' 옆 아이콘을 눌러요.",
       ["노들섬", "전시장", "전시 꾸미", "전시장 걸", "가벽", "내 전시", "작품 가격", "판매", "전시 만들", "전시 보여"]),
    g!("my_hall", "내 공개 전시장", "/portfolio/{me}/gallery", "/portfolio/:profileName/gallery", true,
       "내가 공개한 전시장을 다른 사람이 보는 그대로 봐요.",
       "전시장을 꾸미고 '공개'하면 이 주소를 보내 줄 수 있어요.",
       ["내 전시장 주소", "전시 공유", "공개 전시"]),
    g!("install", "앱으로 설치", "/install", "/install", false,
       "휴대폰 홈 화면에 해피니스 아이콘을 만들어 앱처럼 써요(무료).",
       "PC는 오른쪽 위 내 사진 메뉴 '앱으로 설치하기', 휴대폰은 둘러보기 맨 위 설치 띠에서 열 수 있어요.",
       ["설치", "앱 설치", "홈 화면", "앱스토어", "다운로드", "아이콘", "아이폰", "안드로이드", "앱처럼", "휴대폰 깔"]),
    // ── 사진 ─────────────────────────────────────
    g!("upload", "사진 올리기", "/photo/new", "/photo/new", true,
       "사진을 고르면 바로 올라가요. 제목·비율·색은 자동이고, 아래 알림에서 작업으로 묶거나 되돌릴 수 있어요.",
       "PC는 오른쪽 위 '＋ 올리기', 휴대폰은 아래 가운데 ＋를 눌러요. 화면에 사진을 끌어 놓아도 돼요.",
       ["올리", "올려", "올릴", "업로드", "사진 등록", "사진 추가", "사진 넣", "사진 올라"]),
    g!("photo_detail", "사진 상세", "", "/photo/:id", true,
       "사진 한 장을 크게 보고 좋아요·저장·보드에 담기·댓글을 해요. 내가 쓴 댓글은 댓글 아래 '삭제'로, 내 사진은 내 이름 옆 '수정'·'삭제'로 고치거나 지워요.",
       "어느 목록에서든 사진을 누르면 열려요.",
       ["좋아요", "댓글", "사진 지우", "사진 삭제", "사진 상세", "삭제", "지우"]),
    g!("photo_edit", "사진 정보 수정", "", "/photo/:id/edit", true,
       "내 사진의 제목·설명·장르·판매 정보(가격)를 고쳐요. 사진 자체 보정은 앱에서 하지 않아요.",
       "내 사진 상세에서 내 이름 옆 '수정'을 눌러요.",
       ["제목 바꾸", "사진 수정", "설명 수정", "가격", "판매 정보", "보정", "편집", "설명 고", "설명 바꾸", "제목 고", "설명 다시", "제목 다시"]),
    // ── 내 작업·포트폴리오 ─────────────────────────
    g!("series", "내 작업", "/series", "/series", true,
       "사진을 작업(시리즈)으로 묶고 작업 노트(유형·클라이언트·시기·이야기)를 써요. 초안·대표 작업도 정해요.",
       "PC는 위 메뉴 '내 작업', 휴대폰은 아래 '내 작업' 탭이에요.",
       ["작업", "시리즈", "묶기", "작업 노트", "초안", "대표 작업", "컬렉션", "묶어", "묶는"]),
    g!("portfolio", "내 포트폴리오", "/portfolio/{me}", "/portfolio/:profileName", true,
       "고객이 보는 내 공개 페이지예요. 이 주소를 보내면 사진·작업을 보고 문의·예약을 해요.",
       "PC는 오른쪽 위 내 사진 메뉴 '내 포트폴리오 보기'예요. 주소 이름은 프로필 설정에서 정해요.",
       ["포트폴리오", "내 페이지", "공개 페이지", "주소 보내", "내 주소", "포트폴리오 링크", "포트폴리오 주소"]),
    g!("portfolio_builder", "포트폴리오 직접 구성", "/portfolio-builder", "/portfolio-builder", true,
       "포트폴리오를 블록(소개·대표 작업·사진·가격·후기 등)으로 직접 쌓아요.",
       "프로필 › 톱니(설정) › 포트폴리오 템플릿에서 '직접 구성'을 고르고 '구성 편집하기'를 눌러요.",
       ["템플릿", "블록", "포트폴리오 꾸미", "디자인 바꾸", "레이아웃", "포트폴리오 블록", "포트폴리오 순서", "포트폴리오 어떻게 꾸", "포트폴리오 꾸", "가격표 페이지"]),
    g!("slideshow", "포트폴리오 슬라이드쇼", "/portfolio/{me}/slideshow", "/portfolio/:profileName/slideshow", true,
       "내 포트폴리오를 화면 가득 슬라이드로 보여 줘요. 다른 사이트에 넣는 코드도 만들어요.",
       "내 포트폴리오 화면에서 '슬라이드쇼' 단추를 눌러요.",
       ["슬라이드쇼", "임베드", "홈페이지에 넣", "pdf", "tv", "큰 화면", "틀어"]),
    g!("profile", "프로필", "/profile", "/profile", true,
       "내 사진·저장·작업·출사 기록을 탭으로 봐요.",
       "PC는 오른쪽 위 내 사진 › '프로필', 휴대폰은 아래 맨 오른쪽 탭이에요.",
       ["프로필", "내 정보", "출사 기록", "마이페이지"]),
    g!("settings", "프로필 설정", "/profile?tab=settings", "/profile", true,
       "소개·지역·전문 분야·포트폴리오 템플릿·비밀번호를 바꾸고, 맨 아래에서 계정을 삭제해요. 프로필 사진·커버는 프로필 화면에서 그 사진을 눌러 바꿔요.",
       "프로필 화면 위 톱니 단추를 눌러요.",
       ["설정", "프로필 사진", "아바타", "소개", "비밀번호 변경", "비밀번호 바꾸", "탈퇴", "계정 삭제", "주소 이름", "프로필 바꾸", "프로필 수정", "계정 없애", "활동 지역", "로그아웃", "그만 쓰", "그만 이용", "해지"]),
    g!("saved", "저장함·무드보드", "/profile?tab=saved", "/profile", true,
       "저장한 사진과 이름 붙인 보드(무드보드)를 봐요. 보드는 링크로 공유할 수 있어요.",
       "프로필 › '저장' 탭이에요. 사진 상세 ⋯ 메뉴의 '보드에 담기'로 보드에 넣어요.",
       ["저장", "저장함", "보드", "무드보드", "레퍼런스", "모아 두", "모아두"]),
    g!("analytics", "방문 분석", "/profile?tab=analytics", "/profile", true,
       "포트폴리오 방문·사진 조회·많이 본 작업·문의 전환을 기간별로 봐요.",
       "업무 › '한눈에' 아래쪽 '내 페이지 분석'을 눌러요.",
       ["분석", "통계", "조회수", "방문자", "몇 명이 봤", "방문", "누가 봤", "내 페이지 방문"]),
    g!("feed", "팔로우 피드", "/feed", "/feed", true,
       "내가 팔로우한 작가의 새 사진을 최신순으로 봐요.",
       "둘러보기 홈의 사진 벽에서 '팔로우'를 고르거나 이 화면을 열어요.",
       ["피드", "팔로우", "팔로잉", "구독한 작가", "팔로우한 사진", "팔로우한 작가"]),
    // ── 업무 ────────────────────────────────────
    g!("workspace", "업무 한눈에", "/workspace", "/workspace", true,
       "새 문의·예약 요청·미수금·고객 확인 대기 납품·대기 약속과 다가오는 7일 일정을 한곳에서 봐요.",
       "PC는 위 메뉴 '업무', 휴대폰은 프로필 탭 안 '업무'예요.",
       ["업무", "한눈에", "처리할 일", "밀린 일"]),
    g!("inbox", "문의함", "/inbox", "/inbox", true,
       "포트폴리오로 들어온 촬영 문의를 읽고 답장하고, 예약 링크를 보내요. 문의를 펼쳐 '답장 준비'를 누르면 제가 초안을 써 둬요. 보내는 건 직접 하세요.",
       "업무 › '문의' 탭이에요.",
       ["문의", "문의함", "답장", "고객 연락", "견적"]),
    g!("bookings", "예약 관리", "/bookings", "/bookings", true,
       "촬영 예약 요청을 확정·거절하고, '답장 준비'로 손님에게 보낼 글을 받아요. 촬영 준비 체크리스트와 계약금·잔금(미수금)을 챙겨요.",
       "업무 › '예약' 탭이에요. 예약 받을 요일·시간은 이 화면의 '가용 시간 설정'에서 정해요.",
       ["예약", "예약 요청", "확정", "가용 시간", "예약 받", "계약금", "잔금", "미수금", "체크리스트", "예약 가능", "예약 취소", "예약 설정", "쉬는 날", "휴무", "평일", "촬영 안 하"]),
    g!("calendar", "일정 관리", "/calendar", "/calendar", true,
       "확정된 예약·약속·출사를 한 목록(또는 달력)으로 보고, 구글·애플 캘린더에 넣거나 구독해요.",
       "업무 › '일정' 탭이에요. 캘린더 구독 주소는 목록 아래 카드에 있어요.",
       ["일정", "달력", "캘린더", "구글 캘린더", "구독", "스케줄", "이번 주 일정", "이번 달 일정"]),
    g!("meets", "약속", "/meets", "/meets", true,
       "모델·작가와 1:1로 날짜·장소를 맞추고 채팅해요.",
       "업무 › '약속' 탭이에요. '새 약속'에서 상대를 이름으로 찾아요.",
       ["약속", "모델", "1:1", "채팅", "날짜 맞추"]),
    g!("deliveries", "납품", "/deliveries", "/deliveries", true,
       "고객에게 보정본을 링크로 보내 확인·하트·승인을 받아요. 비밀번호와 기한을 걸 수 있어요.",
       "업무 › '납품' 탭에서 '새 납품 세트'를 눌러요.",
       ["납품", "보정본", "고객에게 보내", "사진 전달", "셀렉", "승인", "결과물", "확인받"]),
    // ── 모임(출사) ────────────────────────────────
    g!("gatherings", "모임", "/gatherings", "/gatherings", false,
       "모집 중인 출사 모임을 보고 참여해요. 맨 위 핀에게 한 줄로 맡기면 모임을 열고 끝까지 챙겨요.",
       "PC는 위 메뉴 '모임', 휴대폰은 아래 두 번째 탭이에요.",
       ["모임", "출사", "같이 찍", "참여", "모집"]),
    g!("gathering_new", "모임 만들기", "/gatherings/new", "/gatherings/new", true,
       "출사나 공연·전시 모임을 열어요. 'AI로 내용 채우기'와 공지 붙여넣기로 칸을 채울 수 있어요.",
       "모임 화면 '+ 모임 만들기'를 눌러요. 핀에게 '다음 주 토요일 바다 출사 6명'처럼 말해도 돼요.",
       ["모임 만들", "모임 만드", "모임 열", "출사 만들", "모집하", "공연 모임", "전시 모임", "출사 열"]),
    g!("gathering_detail", "모임 상세", "", "/gatherings/:id", false,
       "모임 정보와 참여, 이야기(핀 카드·피드·앨범)와 정보(출사 한 롤·장소 투표·빛 예보·준비물) 탭이 있어요.",
       "모임 목록에서 모임을 누르면 열려요.",
       ["참여하기", "참여 취소", "대기", "피드", "준비물", "빛 예보", "색 사냥", "못 가", "모임 취소", "신청 취소"]),
    g!("gathering_manage", "참여자 관리", "", "/gatherings/:id/manage", true,
       "모임장이 참여자·대기자·미참여 사유를 보고 모집을 마감해요.",
       "내가 연 모임 상세에서 '참여자 관리'를 눌러요.",
       ["참여자 관리", "모집 마감", "대기자", "인원 확인", "누가 신청", "신청한 사람", "참여한 사람"]),
    g!("gathering_album", "모임 앨범", "", "/gatherings/:id/album", false,
       "끝난 모임 사진을 모아 보고 베스트 포토를 골라요.",
       "끝난 모임 상세의 '앨범'을 눌러요.",
       ["앨범", "베스트 포토", "모임 사진", "지난 출사", "지난 모임"]),
    g!("gathering_insta", "인스타 글 도우미", "", "/gatherings/:id/insta", true,
       "출사 사진·참여자 인스타 아이디·캡션을 모아 줘요. 게시는 인스타 앱에서 직접 해요.",
       "앨범의 '핀에게 인스타 글 받기'를 누르거나 핀에게 '인스타 글 써줘'라고 말해요.",
       ["인스타", "캡션", "해시태그", "게시물"]),
    g!("gathering_credits", "사진·태그 정리", "", "/gatherings/:id/credits", true,
       "출사 뒤 내 사진에 누가 나왔는지 고르고, 나를 찍은 사진을 허락하고, 인스타 꾸러미를 받아요.",
       "모임 상세 이야기 탭의 '출사 사진 정리' 카드를 눌러요.",
       ["태그", "허락", "누가 나왔", "초상", "크레딧"]),
    g!("gathering_ticket", "예매 준비", "", "/gatherings/:id/ticket", true,
       "공연·전시 모임의 예매 오픈 카운트다운·좌석 우선순위·결과 공유를 해요. 자동 예매는 하지 않아요.",
       "공연·전시 모임 상세 맨 위 예매 카드를 눌러요.",
       ["예매", "티켓", "좌석", "오픈 알림", "선예매"]),
    g!("gathering_calendar", "내 모임 달력", "/gatherings/calendar", "/gatherings/calendar", true,
       "내가 연·참여한 모임을 달력으로 봐요.",
       "모임 화면의 '달력'을 눌러요.",
       ["모임 달력"]),
    g!("notifications", "모임 알림", "/gatherings/notifications", "/gatherings/notifications", true,
       "참여 확정·모집 마감·시작 알림·새 글·좋아요·날짜 투표 같은 모임 알림을 봐요.",
       "'모임' 메뉴 옆 숫자가 새 알림 수예요. 알림 목록은 이 답 아래 단추로 열어요.",
       ["알림", "푸시", "배지", "새 소식", "알림 와", "알림 받"]),
    g!("polls", "월간 출사 투표", "/gatherings/polls", "/gatherings/polls", false,
       "이번 달 출사 날짜 후보(주말·공휴일)에 가능/불가를 표시해요. 확정되면 모임이 열려요.",
       "모임 화면의 '출사 투표'를 눌러요.",
       ["월간 투표", "출사 투표", "날짜 투표", "공휴일"]),
    g!("best", "베스트 포토 순위", "/gatherings/best", "/gatherings/best", false,
       "월간·연간 출사 베스트 포토 순위를 봐요.",
       "모임 화면의 '🏆 베스트'를 눌러요.",
       ["순위", "랭킹", "베스트"]),
    g!("happy", "핀에게 맡기기", "/happy", "/happy", true,
       "한 줄로 모임 열기·확인할 일 모아 보기·다음 날짜 묻기·인스타 글을 핀에게 부탁해요.",
       "모임 화면 맨 위 핀 입력칸에 한 줄로 적어요.",
       ["맡기기", "핀", "해피", "비서", "대신 해"]),
    // ── 계정·도움 ─────────────────────────────────
    g!("login", "로그인", "/login", "/login", false,
       "이메일이나 구글 계정으로 로그인해요.",
       "PC는 오른쪽 위 '로그인', 휴대폰은 아래 맨 오른쪽 탭이에요.",
       ["로그인"]),
    g!("signup", "회원가입", "/signup", "/signup", false,
       "이메일로 가입해요. 포트폴리오 주소 이름을 함께 정해요.",
       "로그인 화면 아래 '회원가입'을 눌러요.",
       ["가입", "회원가입", "계정 만들"]),
    g!("find_account", "아이디·비밀번호 찾기", "/find-account", "/find-account", false,
       "이름·휴대폰으로 가입한 이메일을 찾거나, 메일로 비밀번호 재설정 링크를 받아요.",
       "로그인 화면 비밀번호 아래 '아이디 찾기'나 '비밀번호 찾기'를 눌러요.",
       ["비밀번호 찾", "비밀번호 잊", "비밀번호 까먹", "아이디 찾", "이메일 찾", "재설정", "비밀번호 다시", "잠겼", "이메일 기억", "이메일 잊", "비밀번호 기억", "비밀번호 몰"]),
    g!("reports", "내 신고", "/reports/mine", "/reports/mine", true,
       "내가 신고한 사진의 처리 결과를 봐요.",
       "사진 상세 ⋯ 메뉴 › '신고하기'로 신고하고, 결과는 이 화면에서 봐요.",
       ["신고", "차단", "불쾌", "도용", "저작권", "사진 도용"]),
    g!("privacy", "개인정보처리방침", "/privacy", "/privacy", false,
       "어떤 정보를 왜 모으고 얼마나 보관하는지 적어 둔 문서예요.",
       "로그인·가입 화면 아래 링크로 열어요.",
       ["개인정보", "처리방침"]),
    g!("terms", "이용약관", "/terms", "/terms", false,
       "서비스 이용 규칙이에요.",
       "로그인·가입 화면 아래 링크로 열어요.",
       ["약관", "이용약관"]),
    g!("account_deletion", "계정 삭제 안내", "/account-deletion", "/account-deletion", false,
       "계정을 지우면 무엇이 지워지고 무엇이 남는지 안내해요.",
       "실제 삭제는 프로필 › 톱니(설정) 맨 아래에서 해요.",
       ["삭제되는 정보", "계정 삭제 안내"]),
];

/// 공개 화면 중 핀이 안내하지 않는 것 — 비밀 링크(토큰)·로그인 콜백·관리자. 테스트가 쓴다
#[cfg(test)]
const NOT_GUIDED: &[&str] = &[
    "/oauth/", "/proof/", "/b/", "/reset-password", "/admin", "/unauthorized", "/list", "/editor", "/gallery/edit", "*",
    "/portfolio/:profileName/work/:seriesId", "/inquiry/:profileName", "/booking/:profileName", "/exhibitions/",
    "/meets/:id", "/boards/:id", "/gatherings/polls/", "/gatherings/:id/edit", "/gatherings/:id/story",
];

pub(crate) fn by_id(id: &str) -> Option<&'static Guide> {
    GUIDE.iter().find(|g| g.id == id)
}

fn seg_match(pattern: &str, path: &str) -> bool {
    let p: Vec<&str> = pattern.trim_end_matches('/').split('/').collect();
    let q: Vec<&str> = path.trim_end_matches('/').split('/').collect();
    p.len() == q.len() && p.iter().zip(&q).all(|(a, b)| if a.starts_with(':') { !b.is_empty() } else { a == b })
}

/// 웹이 보낸 지금 화면 → 표 한 줄. 주소+`tab`이 같은 줄을 먼저, 없으면 경로 모양으로
pub(crate) fn screen_of(screen: &str) -> Option<&'static Guide> {
    if screen.is_empty() {
        return None;
    }
    let (path, query) = screen.split_once('?').unwrap_or((screen, ""));
    let tab = query.split('&').find_map(|kv| kv.strip_prefix("tab=")).unwrap_or("");
    if !tab.is_empty() {
        let full = format!("{path}?tab={tab}");
        if let Some(g) = GUIDE.iter().find(|g| g.path == full) {
            return Some(g);
        }
    }
    GUIDE.iter().find(|g| seg_match(g.pattern, path))
}

/// 보낸 화면 주소 정리 — `/`로 시작하는 경로 + `tab`만, 200자, 모르는 글자는 버린다(로그에도 경로만)
pub(crate) fn clean_screen(raw: &str) -> String {
    let raw = raw.trim();
    if !raw.starts_with('/') || raw.starts_with("//") {
        return String::new();
    }
    let (path, query) = raw.split_once('?').unwrap_or((raw, ""));
    let path: String = path.split('#').next().unwrap_or("").chars().filter(|c| c.is_ascii_alphanumeric() || "/-_.".contains(*c)).take(160).collect();
    let tab: String = query
        .split('&')
        .find_map(|kv| kv.strip_prefix("tab="))
        .unwrap_or("")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .take(20)
        .collect();
    if tab.is_empty() { path } else { format!("{path}?tab={tab}") }
}

/// 부르는 말이 들어 있나 — 띄어 쓴 말은 조각이 낱말 첫머리에 차례대로 나와도 된다("비밀번호 잊"은 "비밀번호를 잊어버렸어"에도 맞는다).
/// 낱말 첫머리만 보는 까닭: "못 가"가 "잘못 올렸는데 삭제 가능해"에 맞으면 안 된다
pub(crate) fn word_in(text: &str, word: &str) -> bool {
    if text.contains(word) {
        return true;
    }
    let mut rest = text.split_whitespace();
    word.contains(' ') && word.split(' ').all(|part| rest.any(|w| w.starts_with(part)))
}

/// 줄여 부르는 말 → 표에 적힌 말
const SAME_WORDS: [(&str, &str); 15] = [
    ("비번", "비밀번호"),
    ("패스워드", "비밀번호"),
    ("포폴", "포트폴리오"),
    ("스케쥴", "스케줄"),
    ("프사", "프로필 사진"),
    ("플필", "프로필"),
    ("팔로한", "팔로우한"),
    ("무드보두", "무드보드"),
    ("모임달력", "모임 달력"),
    ("할일", "할 일"),
    ("티비", "tv"),
    ("텔레비전", "tv"),
    ("어케", "어떻게"),
    ("ㅇㄷ", " 어디"),
    ("바꾸는법", "바꾸는 법"),
];

pub(crate) fn plain(text: &str) -> String {
    SAME_WORDS.iter().fold(text.to_lowercase(), |t, (from, to)| t.replace(from, to))
}

/// 말 → 표에서 맞는 줄과 점수(높은 순). 부르는 말이 길수록 높고, 화면 이름이 통째로 들어 있으면 더한다
fn scored(text: &str) -> Vec<(usize, &'static Guide)> {
    let t = plain(text);
    let mut out: Vec<(usize, &Guide)> = GUIDE
        .iter()
        .filter_map(|g| {
            let mut s: usize = g.words.iter().filter(|w| word_in(&t, w)).map(|w| w.chars().count()).sum();
            if t.contains(g.name) {
                // 이름이 부르는 말에도 있으면 두 번 세지 않는다("프로필 사진"이 '프로필'로 가던 것)
                s += if g.words.contains(&g.name) { 1 } else { g.name.chars().count() + 1 };
            }
            (s > 0).then_some((s, g))
        })
        .collect();
    out.sort_by(|a, b| b.0.cmp(&a.0));
    out
}

/// 말 → 표에서 맞는 줄(최대 3)
pub(crate) fn match_guide(text: &str) -> Vec<&'static Guide> {
    scored(text).into_iter().take(3).map(|x| x.1).collect()
}

/// 규칙이 고른 화면이 확실한가 — 낱말 하나만 스쳤거나 2등도 뚜렷하면("내 포트폴리오 방문 통계") AI에게 한 번 더 묻는다(AI가 없으면 규칙 답 그대로)
fn is_sure(text: &str) -> bool {
    let s = scored(text);
    let top = s.first().map_or(0, |x| x.0);
    top >= 4 && s.get(1).is_none_or(|x| x.0 < 4 && x.0 < top)
}

fn has(text: &str, words: &[&str]) -> bool {
    words.iter().any(|w| text.contains(w))
}

const ERROR_WORDS: [&str; 17] = [
    "오류", "에러", "실패", "버그", "고장", "먹통", "멈춰", "멈췄", "멈춤", "튕겨", "튕겼", "꺼져", "깨져", "하얗게", "반응이 없", "이상해", "못 들어가",
];
/// "안 되다·안 올라가다"처럼 "안" 뒤에 오면 고장을 말하는 말머리
const BROKEN_VERBS: [&str; 22] = [
    "써져", "써지",
    "돼", "되", "됩", "된", "올라", "열려", "열리", "보여", "보이", "나와", "나오", "떠", "뜨", "뜹", "눌러", "눌리", "들어가", "와", "불러", "넘어가",
];

/// "안 돼"·"안올라가"·"안 떠요" — "동안"·"보안"의 "안"과 "안 보이게 하고 싶어" 같은 부탁은 뺀다
fn is_broken(t: &str) -> bool {
    t.match_indices('안').any(|(i, m)| {
        let before = t[..i].chars().last().unwrap_or(' ');
        let after = t[i + m.len()..].trim_start();
        !"동보제불방미".contains(before) && !after.starts_with("보이게") && BROKEN_VERBS.iter().any(|v| after.starts_with(v))
    })
}
const SCREEN_WORDS: [&str; 14] = ["보고 있는 데", "보고 있는 화면", "여기 뭐", "여기 어디", "이거 뭐", "이 화면", "이 페이지", "여기서", "여기는", "여긴", "이건 뭐", "이게 뭐", "지금 화면", "이 화면에서"];
const NEXT_WORDS: [&str; 14] = ["오늘 할 일", "할 일 정리", "할 일 뭐", "할 일이 뭐", "뭐 하면", "뭘 하면", "뭐부터", "무엇부터", "다음에 뭐", "오늘 뭐", "뭐 해야", "뭘 해야", "할 거 있", "할 게 있"];
const ASK_WORDS: [&str; 22] = [
    "는 곳", "려면", "수 있", "보고", "보기",
    "어디", "어떻게", "방법", "하는 법", "하는법", "뭐야", "뭐예요", "뭔가요", "무엇", "찾", "알려", "있어?", "있나", "되나", "할 수 있", "싶어", "궁금",
];

/// 핀 길잡이가 고른 갈래
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Kind {
    Guide,
    Screen,
    Next,
    Error,
    Agent,
    Help,
}

impl Kind {
    fn key(self) -> &'static str {
        match self {
            Kind::Guide => "GUIDE",
            Kind::Screen => "SCREEN",
            Kind::Next => "NEXT",
            Kind::Error => "ERROR",
            Kind::Agent => "AGENT",
            Kind::Help => "HELP",
        }
    }
    fn parse(s: &str) -> Option<Kind> {
        Some(match s {
            "GUIDE" => Kind::Guide,
            "SCREEN" => Kind::Screen,
            "NEXT" => Kind::Next,
            "ERROR" => Kind::Error,
            "AGENT" => Kind::Agent,
            "HELP" => Kind::Help,
            _ => return None,
        })
    }
}

/// 규칙으로 갈래 고르기(단위 테스트로 고정). 순서: 막힘 → 이 화면 → 다음 할 일 → 길 묻기 → 모임 일 → 표에 있는 말 → 모름(Help)
pub(crate) fn classify_guide(raw: &str, screen_known: bool) -> Kind {
    let t = plain(raw);
    if has(&t, &ERROR_WORDS) || is_broken(&t) {
        return Kind::Error;
    }
    if screen_known && has(&t, &SCREEN_WORDS) {
        return Kind::Screen;
    }
    if has(&t, &NEXT_WORDS) {
        return Kind::Next;
    }
    let matched = !match_guide(&t).is_empty();
    // 화면 이름 없이 "이거 어떻게 하는 거지?" — 지금 보는 화면 이야기다
    if screen_known && !matched && has(&t, &["이거 어떻게", "이건 어떻게", "이거 어떡"]) {
        return Kind::Screen;
    }
    let outing = has(&t, &["모임", "출사"]);
    let intent = classify(&t);
    // "내 모임 상황 알려줘"는 쓰는 법이 아니라 내 모임 일이다
    if intent == Intent::Status && outing && has(&t, &["상황", "진행", "어때"]) && !has(&t, &["방법", "는 법"]) {
        return Kind::Agent;
    }
    // 날짜와 인원을 함께 말했으면 "알려줘"·"싶어"가 섞여 있어도 모임을 열자는 말이다
    if intent == Intent::Open && has_when(&t) && has_count(&t) {
        return Kind::Agent;
    }
    // "글 대신 써줄 수 있어?"는 쓰는 법이 아니라 부탁이다
    if intent == Intent::Insta && has(&t, &["써줄", "써 줄", "써줘", "써 줘", "만들어줄", "만들어 줄"]) {
        return Kind::Agent;
    }
    if matched && has(&t, &ASK_WORDS) {
        return Kind::Guide;
    }
    // 모임 규칙은 "알려줘"·"오늘"만 있어도 모임 일로 읽는다 — 여기서는 모임 이야기일 때만 맡긴다("오늘 날씨 어때?"가 모임 열기로 가던 것)
    let about_outing = match intent {
        Intent::Help => false,
        Intent::Insta | Intent::DatePoll => true,
        Intent::Status => outing || has(&t, &["할 일", "할일", "확인할", "챙길", "밀린", "맡긴"]),
        // "내 모임 전부 삭제해"를 '전부 삭제'라는 곳에서 모임을 여는 말로 읽지 않는다
        Intent::Open | Intent::OpenAsk if has(&t, &["삭제", "지워", "없애", "취소"]) => false,
        Intent::Open | Intent::OpenAsk => outing || has(&t, &["모집", "모아줘", "모아 줘", "명", "사람", "가자", "열어"]),
    };
    if about_outing {
        return Kind::Agent;
    }
    if matched { Kind::Guide } else { Kind::Help }
}

fn link(g: &Guide, profile: Option<&str>) -> Option<Value> {
    if g.path.is_empty() {
        return None;
    }
    let path = if g.path.contains("{me}") { g.path.replace("{me}", profile?) } else { g.path.to_string() };
    Some(json!({ "id": g.id, "name": g.name, "path": path }))
}

fn links(gs: &[&Guide], profile: Option<&str>) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    for g in gs {
        if let Some(l) = link(g, profile)
            && !out.iter().any(|o| o["path"] == l["path"])
        {
            out.push(l);
        }
        if out.len() == 3 {
            break;
        }
    }
    out
}

/// 할 일 이름으로 시작하는 짧은 답 — 자세한 건 바로 아래 순서가 말한다
fn task_reply(name: &str, need_login: bool) -> String {
    let login = if need_login { " 로그인한 뒤에 할 수 있어요." } else { "" };
    format!("{name}, 이 순서대로 해 보세요.{login}")
}

fn guide_reply(g: &Guide, guest: bool) -> String {
    let login = if g.auth && guest { " 로그인하면 쓸 수 있어요." } else { "" };
    format!("{}은(는) {}{login}", g.name, g.does).replace("은(는)", josa(g.name))
}

/// 받침 있으면 "은", 없으면 "는"
fn josa(word: &str) -> &'static str {
    let last = word.trim_end_matches(|c: char| !c.is_alphanumeric()).chars().last().unwrap_or('가');
    let code = last as u32;
    if (0xAC00..=0xD7A3).contains(&code) && (code - 0xAC00) % 28 != 0 { "은" } else { "는" }
}

const HELP_REPLY: &str = "앱 쓰는 법이라면 뭐든 물어보세요. 예) 사진 올리는 법, 예약 받는 법, 이 화면은 뭐야, 오늘 뭐 하면 돼? 모임은 '다음 주 토요일 바다 출사 6명'처럼 말하면 핀이 대신 열고 챙겨요.";
const SUPPORT: &str = "support@happiness.io.kr";

const ERROR_STEPS: [&str; 4] = [
    "화면을 한 번 새로 고쳐 주세요.",
    "로그인이 풀렸다면 다시 로그인해 주세요.",
    "인터넷 연결이 약하면 잠시 뒤 다시 해 주세요.",
    "그래도 안 되면 무엇을 눌렀는지와 함께 support@happiness.io.kr로 알려 주세요.",
];

/// 기억 ① — 내 기록을 읽어 지금 할 일 하나(+ 나머지 칩). 규칙은 웹 `utils/homeNow.ts` `pickHomeNow`와 같은 순서
async fn next_for(db: &sqlx::PgPool, me: i64) -> AppResult<(String, Vec<Value>)> {
    let now = wall_clock_now();
    let (inquiries, bookings, meets, photos): (i64, i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM inquiries WHERE receiver_member_id = $1 AND is_read = false), \
                (SELECT count(*) FROM bookings WHERE member_id = $1 AND status = 'REQUESTED'), \
                (SELECT count(*) FROM meets WHERE receiver_id = $1 AND status = 'PENDING'), \
                (SELECT count(*) FROM photos WHERE member_id = $1)",
    )
    .bind(me)
    .fetch_one(db)
    .await
    .map_err(AppError::internal)?;
    let next: Option<(i64, String, chrono::NaiveDateTime, String)> = sqlx::query_as(
        "SELECT g.id, g.title, g.start_date_time, g.status FROM gatherings g \
         WHERE g.status IN ('RECRUITING','RECRUITMENT_CLOSED','SCHEDULED','ONGOING') AND g.end_date_time > $2 \
           AND (g.created_by = $1 OR EXISTS (SELECT 1 FROM gathering_participants p WHERE p.gathering_id = g.id AND p.member_id = $1 AND p.status = 'PARTICIPATING')) \
         ORDER BY g.start_date_time ASC, g.id ASC LIMIT 1",
    )
    .bind(me)
    .bind(now)
    .fetch_optional(db)
    .await
    .map_err(AppError::internal)?;
    let item = |name: &str, path: String| json!({ "id": "next", "name": name, "path": path });
    let outing = next.as_ref().map(|(id, title, start, status)| {
        let soon = status == "ONGOING" || *start <= now + Duration::days(1);
        (soon, format!("{} 출사 '{}'", kst_label(*start), title), item(&slice(title, 20), format!("/gatherings/{id}")))
    });
    let mut parts: Vec<(String, Value)> = Vec::new();
    if let Some((true, text, l)) = &outing {
        parts.push((format!("{text}가 곧 시작해요. 준비물과 장소를 확인해 주세요."), l.clone()));
    }
    if inquiries > 0 {
        parts.push((format!("새 촬영 문의 {inquiries}건이 답장을 기다려요."), item("문의함", "/inbox".into())));
    }
    if bookings > 0 {
        parts.push((format!("예약 요청 {bookings}건을 확정하거나 거절해 주세요."), item("예약 관리", "/bookings".into())));
    }
    if meets > 0 {
        parts.push((format!("응답을 기다리는 약속 {meets}건이 있어요."), item("약속", "/meets".into())));
    }
    if let Some((false, text, l)) = &outing {
        parts.push((format!("다음 일정은 {text}예요."), l.clone()));
    }
    if parts.is_empty() {
        if photos == 0 {
            parts.push(("먼저 사진 한 장을 올려 보세요. 고르기만 하면 바로 올라가요.".into(), item("사진 올리기", "/photo/new".into())));
        } else {
            let recruiting: i64 = sqlx::query_scalar("SELECT count(*) FROM gatherings WHERE status = 'RECRUITING' AND recruitment_end_date_time > $1")
                .bind(now)
                .fetch_one(db)
                .await
                .map_err(AppError::internal)?;
            if recruiting > 0 {
                parts.push((format!("지금 할 일은 없어요. 모집 중인 출사 {recruiting}개에 참여해 볼까요?"), item("모임", "/gatherings".into())));
            } else {
                parts.push(("지금 할 일은 없어요. 출사 모임을 열어 볼까요? 핀에게 한 줄로 말해도 돼요.".into(), item("모임 만들기", "/gatherings/new".into())));
            }
        }
    }
    let reply = parts.iter().map(|p| p.0.as_str()).take(3).collect::<Vec<_>>().join(" ");
    let links = parts.into_iter().map(|p| p.1).take(3).collect();
    Ok((reply, links))
}

/// AI에게 줄 표 요약 — id|이름|하는 일(로그인 필요 표시). 회원과 무관한 값만
fn guide_brief() -> String {
    GUIDE.iter().map(|g| format!("{}|{}|{}{}|{}", g.id, g.name, g.does, if g.auth { " (로그인)" } else { "" }, g.how)).collect::<Vec<_>>().join("\n")
}

/// 화면 안내 표에 넣기 어려운 사실 — 자주 묻는데 AI가 지어내기 쉬운 것. 기능이 바뀌면 여기도 고친다
const FACTS: &str = "- 앱 안에서 돈을 내는 기능(결제·구독·유료 요금제·환불)은 없다. 예약의 계약금·잔금은 받았는지 적어 두는 칸이다.\n\
- 사진 보정(밝기·색·자르기)은 없다. 올린 사진 파일을 다른 파일로 바꾸는 기능도 없다. 지우고 다시 올린다.\n\
- 사진 순서를 손으로 바꾸는 기능은 없다. 포트폴리오 직접 구성에서는 블록 순서를 바꿀 수 있다.\n\
- 사진 신고는 사진 상세 ⋯ 메뉴의 '신고하기'로 한다. ⋯ 메뉴로는 사진만 신고된다.\n\
- 내가 쓴 댓글은 그 사진 상세의 댓글 아래 '삭제'를 눌러 지운다.\n\
- 댓글 신고와 회원 차단은 앱에서 할 수 없다. 이 둘을 물으면 메뉴를 안내하지 말고 support@happiness.io.kr로 알려 달라고만 한다.\n\
- 사진 도용·불쾌한 사진은 고장이 아니라 신고할 일이다(kind GUIDE, reports).\n\
- 앱 스토어·플레이 스토어에는 아직 없다. 홈 화면에 추가해 앱처럼 쓴다.\n\
- 공연 표 자동 예매·좌석 자동 선택은 하지 않는다.";

/// AI가 고른 것(검사한 값)
#[derive(Debug, PartialEq)]
pub(crate) struct AiGuide {
    pub kind: Kind,
    pub reply: String,
    pub ids: Vec<&'static str>,
    pub steps: Vec<String>,
}

fn tidy(v: Option<&Value>, n: usize) -> String {
    let raw = v.and_then(Value::as_str).unwrap_or("");
    let t = ai::collapse_spaces(&ai::remove_urls(&ai::remove_tags(raw)));
    let t: String = t.chars().filter(|c| !matches!(c, '<' | '>' | '{' | '}' | '[' | ']')).collect();
    slice(crate::js::trim(&t), n)
}

/// AI JSON → 검사한 값. 표에 없는 id·링크·태그는 버린다, 답이 비면 None(규칙 답으로)
pub(crate) fn normalize_guide(v: &Value) -> Option<AiGuide> {
    let kind = v.get("kind").and_then(Value::as_str).and_then(|s| Kind::parse(s.trim().to_uppercase().as_str())).unwrap_or(Kind::Help);
    let reply = tidy(v.get("reply"), 200);
    let mut ids: Vec<&'static str> = Vec::new();
    for id in v.get("linkIds").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str) {
        if let Some(g) = by_id(id.trim())
            && !ids.contains(&g.id)
        {
            ids.push(g.id);
        }
        if ids.len() == 3 {
            break;
        }
    }
    // 로그인이 필요한 화면은 열면 로그인으로 넘어간다 — 갈 곳이 따로 있으면 로그인 단추는 뺀다
    if ids.iter().any(|id| !matches!(*id, "login" | "signup" | "find_account")) {
        ids.retain(|id| *id != "login");
    }
    let steps: Vec<String> =
        v.get("steps").and_then(Value::as_array).into_iter().flatten().map(|s| tidy(Some(s), 80)).filter(|s| !s.is_empty()).take(4).collect();
    if reply.is_empty() && kind != Kind::Agent {
        return None;
    }
    Some(AiGuide { kind, reply, ids, steps })
}

/// 같은 말·같은 화면·같은 로그인 여부면 1시간 동안 다시 부르지 않는다(횟수 안 셈) — 회원과 무관한 값만 담는다
static GUIDE_CACHE: ai::OrderedCache<Value> = ai::OrderedCache::new(300, 3_600_000);

async fn ask_ai(st: &AppState, who: &str, text: &str, screen: Option<&Guide>, guest: bool) -> Option<AiGuide> {
    let key = ai::key()?;
    let screen_id = screen.map_or("", |g| g.id);
    let cache_key = format!("{guest}|{screen_id}|{text}");
    let raw = match GUIDE_CACHE.get(&cache_key) {
        Some(v) => v,
        None => {
            if !st.limits.allow(&format!("happy-guide-ai:{who}"), 15, 600).await {
                return None;
            }
            let user_text = format!(
                "[앱 안내 표]\nid|이름|하는 일|가는 길\n{}\n[할 일별 순서]\nid|할 일|순서\n{}\n[아는 사실]\n{FACTS}\n[지금 화면] {}\n[로그인] {}\n{}",
                guide_brief(),
                happy_steps::brief(),
                if screen_id.is_empty() { "모름" } else { screen_id },
                if guest { "안 함" } else { "함" },
                ai::untrusted("회원 말", &ai::redact_pii(text)),
            );
            let v = helper::gemini_chat(st, &key, ai::HAPPY_GUIDE_SYSTEM, &user_text, "핀 길잡이").await?;
            GUIDE_CACHE.set(cache_key, v.clone());
            v
        }
    };
    normalize_guide(&raw)
}

/// POST /api/happy/chat {text 1~300자, screen?} → {kind, reply, links[], steps[], agent?, source}
/// 로그인하지 않아도 길 안내·화면 설명·막힘 도움은 된다. 다음 할 일·모임 맡기기는 로그인 회원만
async fn chat(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::resolve(&st, &p.headers).await;
            let text = clean(java::json_string(p.body.get("text"))?);
            if !(1..=300).contains(&ai::len16(&text)) {
                return Err(AppError::status(400, "핀에게 물어볼 말을 300자 안으로 적어 주세요."));
            }
            let screen_raw = p.body.get("screen").and_then(Value::as_str).unwrap_or("");
            let screen = screen_of(&clean_screen(screen_raw));
            let who = match &user {
                Some(u) => format!("m{}", u.id),
                None => format!("ip{}", ip_of(&st, &p.headers, p.peer)),
            };
            let (limit, window) = if user.is_some() { (30, 600) } else { (10, 600) };
            if !st.limits.allow(&format!("happy-guide:{who}"), limit, window).await {
                return Err(AppError::status(429, "잠시 후 다시 물어봐 주세요."));
            }
            let guest = user.is_none();
            let profile: Option<String> = match (&user, st.db.as_ref()) {
                (Some(u), Some(db)) => sqlx::query_scalar("SELECT profile_name FROM members WHERE id = $1")
                    .bind(u.id)
                    .fetch_optional(db)
                    .await
                    .map_err(AppError::internal)?
                    .flatten(),
                _ => None,
            };
            let profile = profile.as_deref().filter(|s| !s.is_empty());

            let mut kind = classify_guide(&text, screen.is_some());
            let mut source = "RULE";
            let mut ai_pick: Option<AiGuide> = None;
            if (kind == Kind::Help || kind == Kind::Guide && !is_sure(&text))
                && let Some(a) = ask_ai(&st, &who, &text, screen, guest).await
            {
                kind = a.kind;
                source = "AI";
                ai_pick = Some(a);
            }
            // 로그인이 필요한 갈래는 비로그인에게 안내만
            if guest && matches!(kind, Kind::Next | Kind::Agent) {
                let out = json!({
                    "kind": "HELP", "reply": "로그인하면 핀이 내 할 일을 챙기고 모임 일도 대신 해요.",
                    "links": links(&[by_id("login").unwrap(), by_id("signup").unwrap()], None), "steps": [], "agent": null, "source": source,
                });
                return Ok(json_response(200, &out));
            }

            let mut reply_text: String;
            let mut out_links: Vec<Value> = Vec::new();
            let mut steps: Vec<String> = Vec::new();
            let mut agent = Value::Null;
            match kind {
                Kind::Agent => {
                    let me = user.as_ref().map(|u| u.id).unwrap_or_default();
                    let a = happy_chat::answer(&st, me, &text).await?;
                    reply_text = a["reply"].as_str().unwrap_or("").to_string();
                    agent = a;
                }
                Kind::Next => {
                    let me = user.as_ref().map(|u| u.id).unwrap_or_default();
                    let (r, l) = next_for(db(&st)?, me).await?;
                    reply_text = r;
                    out_links = l;
                }
                Kind::Screen => {
                    let g = screen.or_else(|| ai_pick.as_ref().and_then(|a| a.ids.first()).and_then(|id| by_id(id)));
                    match g {
                        Some(g) => {
                            reply_text = format!("지금 화면은 '{}'이에요. {}", g.name, g.does);
                            let related: Vec<&Guide> = match_guide(&text).into_iter().filter(|x| x.id != g.id).collect();
                            out_links = links(&related, profile);
                        }
                        None => reply_text = "어느 화면인지 모르겠어요. 화면 이름을 알려 주시면 설명해 드릴게요.".into(),
                    }
                }
                Kind::Error => {
                    let gs: Vec<&Guide> = match_guide(&text).into_iter().chain(screen).collect();
                    reply_text = match gs.first() {
                        Some(g) => format!("'{}'에서 막히셨군요. 아래 순서로 해 보세요.", g.name),
                        None => "막히셨군요. 아래 순서로 해 보세요.".into(),
                    };
                    steps = ERROR_STEPS.iter().map(|s| s.to_string()).collect();
                    out_links = links(&gs, profile);
                }
                Kind::Guide | Kind::Help => {
                    let gs: Vec<&Guide> = match &ai_pick {
                        Some(a) => a.ids.iter().filter_map(|id| by_id(id)).collect(),
                        None => match_guide(&text),
                    };
                    match (&ai_pick, gs.first()) {
                        (Some(a), g) => {
                            reply_text = a.reply.clone();
                            // AI가 고른 화면에 정해 둔 순서가 있으면 단추 이름이 확인된 그 순서를 쓴다
                            if let Some(t) = g.and_then(|g| happy_steps::task_for(g.id, &text)) {
                                steps = t.steps.iter().map(|s| s.to_string()).collect();
                            }
                        }
                        (None, Some(g)) => {
                            // 하려는 일이 분명하면 그 일의 순서로, 아니면 화면 설명으로
                            if let Some(t) = happy_steps::task_for(g.id, &text) {
                                reply_text = task_reply(t.name, g.auth && guest);
                                steps = t.steps.iter().map(|s| s.to_string()).collect();
                            } else {
                                reply_text = guide_reply(g, guest);
                                steps.push(g.how.to_string());
                            }
                        }
                        (None, None) => reply_text = HELP_REPLY.into(),
                    }
                    out_links = links(&gs, profile);
                }
            }
            if let Some(a) = &ai_pick
                && steps.is_empty()
            {
                steps = a.steps.clone();
            }
            if reply_text.is_empty() {
                reply_text = HELP_REPLY.into();
            }
            if kind == Kind::Error && !reply_text.contains(SUPPORT) && steps.is_empty() {
                steps.push(format!("그래도 안 되면 {SUPPORT}로 알려 주세요."));
            }
            tracing::info!(
                "[HAPPY_GUIDE] kind={} source={source} screen={} by={} links={}",
                kind.key(),
                screen.map_or("-", |g| g.id),
                if guest { "guest" } else { "member" },
                out_links.len()
            );
            Ok(json_response(
                200,
                &json!({ "kind": kind.key(), "reply": reply_text, "links": out_links, "steps": steps, "agent": agent, "source": source }),
            ))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_are_unique_and_rows_are_filled() {
        for (i, g) in GUIDE.iter().enumerate() {
            assert!(GUIDE[..i].iter().all(|x| x.id != g.id), "id 겹침: {}", g.id);
            assert!(!g.name.is_empty() && !g.does.is_empty() && !g.how.is_empty() && !g.words.is_empty(), "빈 칸: {}", g.id);
            assert!(g.pattern.starts_with('/'), "경로 모양: {}", g.id);
            assert!(g.path.is_empty() || g.path.starts_with('/'), "주소: {}", g.id);
            // 링크 주소는 그 줄의 경로 모양과 같은 화면이어야 한다
            if !g.path.is_empty() {
                let p = g.path.replace("{me}", "someone");
                let p = p.split('?').next().unwrap();
                assert!(seg_match(g.pattern, p), "주소와 모양이 다름: {}", g.id);
            }
        }
    }

    /// 웹 `App.tsx`와 `app/`의 화면 경로를 모두 읽어, 표에 없는 화면이 생기면 실패한다(새 화면은 표에 넣거나 NOT_GUIDED에 사유와 함께)
    #[test]
    fn guide_covers_web_routes() {
        let src = include_str!("../../../web/src/App.tsx");
        let mut routes: Vec<String> = Vec::new();
        for part in src.split("path=\"").skip(1) {
            if let Some(end) = part.find('"') {
                routes.push(part[..end].to_string());
            }
        }
        assert!(routes.len() > 50, "App.tsx 경로를 못 읽음: {}", routes.len());
        routes.extend(["/privacy", "/terms", "/account-deletion"].map(String::from));
        for r in &routes {
            let skipped = NOT_GUIDED.iter().any(|n| r == n || (n.ends_with('/') && r.starts_with(n)) || r.starts_with(n) && n.len() > 1 && !n.ends_with(':'));
            if skipped {
                continue;
            }
            assert!(GUIDE.iter().any(|g| g.pattern == r), "앱 안내 표에 없는 화면: {r}");
        }
        // 표의 모양은 모두 실제 화면이어야 한다
        for g in GUIDE {
            assert!(routes.iter().any(|r| r == g.pattern), "웹에 없는 화면: {} {}", g.id, g.pattern);
        }
    }

    #[test]
    fn finds_screens() {
        assert_eq!(screen_of("/photo/12").map(|g| g.id), Some("photo_detail"));
        assert_eq!(screen_of("/photo/12/edit").map(|g| g.id), Some("photo_edit"));
        assert_eq!(screen_of("/explore?tab=works").map(|g| g.id), Some("explore_works"));
        assert_eq!(screen_of("/explore").map(|g| g.id), Some("explore"));
        assert_eq!(screen_of("/profile?tab=settings").map(|g| g.id), Some("settings"));
        assert_eq!(screen_of("/gatherings/5/insta").map(|g| g.id), Some("gathering_insta"));
        assert_eq!(screen_of("/portfolio/kim").map(|g| g.id), Some("portfolio"));
        assert!(screen_of("/nope/x").is_none());
        assert!(screen_of("").is_none());
    }

    #[test]
    fn cleans_screen() {
        assert_eq!(clean_screen("/explore?tab=photos&q=비밀"), "/explore?tab=photos");
        assert_eq!(clean_screen("/proof/abc#x"), "/proof/abc");
        assert_eq!(clean_screen("https://evil.example/x"), "");
        assert_eq!(clean_screen("//evil.example"), "");
        assert_eq!(clean_screen("/a<script>"), "/ascript");
    }

    #[test]
    fn reads_kinds() {
        assert_eq!(classify_guide("사진 어떻게 올려?", false), Kind::Guide);
        assert_eq!(classify_guide("예약 받는 법 알려줘", false), Kind::Guide);
        assert_eq!(classify_guide("비밀번호 바꾸고 싶어", false), Kind::Guide);
        assert_eq!(classify_guide("모임 어떻게 만들어?", false), Kind::Guide);
        assert_eq!(classify_guide("이 화면은 뭐야?", true), Kind::Screen);
        assert_eq!(classify_guide("오늘 뭐 하면 돼?", false), Kind::Next);
        assert_eq!(classify_guide("업로드가 안 돼요", false), Kind::Error);
        assert_eq!(classify_guide("다음 주 토요일 성수동 출사 6명 모아줘", false), Kind::Agent);
        assert_eq!(classify_guide("인스타 글 써줘", false), Kind::Agent);
        assert_eq!(classify_guide("할 일 확인", false), Kind::Agent);
        assert_eq!(classify_guide("안녕", false), Kind::Help);
    }

    #[test]
    fn matches_rows_by_words() {
        assert_eq!(match_guide("사진 올리는 법").first().map(|g| g.id), Some("upload"));
        assert_eq!(match_guide("납품 링크 보내는 법").first().map(|g| g.id), Some("deliveries"));
        assert_eq!(match_guide("가용 시간 어디서 정해").first().map(|g| g.id), Some("bookings"));
        assert_eq!(match_guide("비밀번호를 잊어버렸어").first().map(|g| g.id), Some("find_account"));
        assert_eq!(match_guide("캘린더 구독").first().map(|g| g.id), Some("calendar"));
        assert!(match_guide("안녕").is_empty());
    }

    #[test]
    fn makes_links() {
        let me = by_id("portfolio").unwrap();
        assert_eq!(link(me, Some("kim")).unwrap()["path"], "/portfolio/kim");
        assert!(link(me, None).is_none(), "주소 이름이 없으면 링크 없음");
        assert!(link(by_id("photo_detail").unwrap(), None).is_none());
        let ls = links(&[by_id("explore").unwrap(), by_id("explore").unwrap(), by_id("upload").unwrap()], None);
        assert_eq!(ls.len(), 2);
    }

    #[test]
    fn particle() {
        assert_eq!(josa("문의함"), "은");
        assert_eq!(josa("둘러보기"), "는");
        assert_eq!(guide_reply(by_id("upload").unwrap(), true).starts_with("사진 올리기는"), true);
        assert!(guide_reply(by_id("upload").unwrap(), true).ends_with("로그인하면 쓸 수 있어요."));
    }

    #[test]
    fn normalizes_ai() {
        let v = json!({
            "kind": "guide", "reply": "<b>사진</b>은 https://x.y 에서 올려요",
            "linkIds": ["upload", "upload", "no_such", "series", "inbox", "calendar"],
            "steps": ["오른쪽 위 '＋ 올리기'", "", "a", "b", "c", "d"]
        });
        let a = normalize_guide(&v).unwrap();
        assert_eq!(a.kind, Kind::Guide);
        assert!(!a.reply.contains("http") && !a.reply.contains('<'));
        assert_eq!(a.ids, vec!["upload", "series", "inbox"]);
        assert_eq!(a.steps.len(), 4);
        assert!(normalize_guide(&json!({ "kind": "GUIDE", "reply": "" })).is_none());
        assert_eq!(normalize_guide(&json!({ "kind": "AGENT" })).map(|a| a.kind), Some(Kind::Agent));
        assert_eq!(normalize_guide(&json!({ "kind": "DROP TABLE", "reply": "네" })).map(|a| a.kind), Some(Kind::Help));
    }

    /// 회원이 실제로 할 만한 질문 묶음(`tests/data/happy_questions.tsv`) → (맞음, 틀린 줄). 묶음 이름으로 나눠 채점한다
    fn score(group: &str) -> (usize, Vec<String>) {
        let mut ok = 0;
        let mut bad = Vec::new();
        for line in include_str!("../../tests/data/happy_questions.tsv").lines() {
            let c: Vec<&str> = line.split('\t').collect();
            if c.len() != 5 || c[0] != group {
                continue;
            }
            let (q, screen, want, ids) = (c[1], c[2], c[3], c[4]);
            let on = screen_of(screen);
            assert!(screen.is_empty() || on.is_some(), "없는 화면: {screen}");
            assert!(ids.split(',').all(|id| id.is_empty() || by_id(id).is_some()), "없는 id: {ids}");
            let kind = classify_guide(q, on.is_some());
            let got = if kind == Kind::Help { "ASK" } else { kind.key() };
            let first = match kind {
                Kind::Screen => on.map_or("", |g| g.id),
                Kind::Guide => match_guide(q).first().map_or("", |g| g.id),
                _ => "",
            };
            if got == want && (ids.is_empty() || ids.split(',').any(|id| id == first)) {
                ok += 1;
            } else {
                let ai = if kind == Kind::Help || kind == Kind::Guide && !is_sure(q) { " [AI에게 넘김]" } else { "" };
                bad.push(format!("{q} → {got} {first} (맞는 답 {want} {ids}){ai}"));
            }
        }
        (ok, bad)
    }

    /// 실제로 물을 법한 말 묶음(tests/data/happy_questions.tsv) — 규칙이 틀린 답을 단정하면 안 되고,
    /// 모르면 AI에게 넘겨야 한다. 최소 개수는 12-24 결과에서 조금 뺀 값
    #[test]
    fn answers_real_questions() {
        for (g, least) in [("A", 77), ("B", 39), ("C", 29)] {
            let (ok, bad) = score(g);
            println!("묶음 {g}: {ok}/{}\n  {}", ok + bad.len(), bad.join("\n  "));
            let wrong: Vec<&String> = bad.iter().filter(|b| !b.contains("AI에게")).collect();
            assert!(wrong.is_empty(), "AI에게도 안 묻고 틀림: {wrong:?}");
            assert!(ok >= least, "묶음 {g}: {ok}개만 맞음(최소 {least})");
        }
    }
}
