/**
 * GOOtester V12 — Wave 6 Global Internationalization (i18n) & Multilingual GEO Dataset
 * ------------------------------------------------------------------------------------
 * Single source of truth for Wave 6 localized developer hubs and cross-language pillar guides:
 * - /ko, /ja, /de, /fr, /hi (WAVE6_I18N_LANDING_HUBS — 5 new Tier-1 localized developer hubs)
 * - I18N_GUIDE_TOPICS (3 cross-language pillar guide topics with reciprocal English hreflang targets)
 * - /:lang/guides/:topicSlug (I18N_PILLAR_GUIDES — 30 native-idiomatic technical guides across 10 languages)
 *
 * Truthfulness, Security & Compliance Invariants (V12):
 * - Zero fake customer testimonials, zero fabricated Play Store reviews/ratings, zero approval guarantees.
 * - Google Play alone evaluates apps and grants or denies Production Access.
 * - GOOtester's service clock starts ONLY after Play Console Google Group (gootester-community@googlegroups.com)
 *   configuration is verified and real human recruitment begins — never at checkout.
 * - Automated physical-device ARM64 ADB QA diagnostics (RAM PSS, gfxinfo frame jank %, crash/ANR counts)
 *   are tracked strictly separately and NEVER count toward the 12-to-25 consented human tester target.
 * - Transparent one-time USD per-app pricing via Dodo Payments:
 *   Basic ($6: 12 testers / 14d / 0 buffer),
 *   Standard ($12: 15 testers / 16d incl. 2 buffer days + separate physical-device ADB QA),
 *   Premium ($20: 25 testers / 24d incl. 3 buffer days + separate physical-device ADB QA + multi-release lineage).
 * - Email allowlist strictly enforced: only @gootester.com and @example.com addresses appear in examples.
 */

import {
  WAVE7_I18N_PILLAR_GUIDES,
  WAVE7_NEW_GUIDE_TOPIC_META
} from "./seo_wave7_i18n.js";

function deepFreeze(obj) {
  if (!obj || typeof obj !== "object" || Object.isFrozen(obj)) {
    return obj;
  }
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return obj;
}

function normalizeLookupKey(raw) {
  if (!raw || typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/^\/+|\/+$/g, "");
}

export const WAVE6_SUPPORTED_I18N_LANGS = Object.freeze(["ko", "ja", "de", "fr", "hi"]);

export const ALL_SUPPORTED_I18N_LANGS = Object.freeze([
  "vi",
  "pt",
  "es",
  "id",
  "tr",
  "ko",
  "ja",
  "de",
  "fr",
  "hi",
  "pl",
  "it",
  "nl",
  "th",
  "zh"
]);

export const I18N_GUIDE_TOPIC_SLUGS = Object.freeze([
  "12-testers-14-days",
  "fix-item-not-found-404",
  "production-access-rejected-fix",
  "developer-verification-2027"
]);

export const WAVE6_I18N_LANDING_HUBS = deepFreeze({
  ko: {
    langCode: "ko",
    hreflang: "ko",
    ogLocale: "ko_KR",
    nativeName: "한국어",
    canonicalPath: "/ko",
    metaTitle:
      "구글 플레이 비공개 테스트 12명 14일 & 프로덕션 액세스 준비 ($6–$20) — GOOtester",
    metaDescription:
      "구글 플레이 비공개 테스트 12명 14일 요건 충족과 프로덕션 액세스 승인 거절 해결을 위한 실제 안드로이드 테스터 코디네이션 ($6 Basic, $12 Standard, $20 Premium 앱당 단건 결제 · Play Console 권한 공유 불필요).",
    eyebrow: "앱당 단건 결제 구글 플레이 비공개 테스트 · 12~25명 실제 인간 테스터",
    heroTitle: "개발에만 집중하세요. 구글 플레이 비공개 테스트 12명 14일 과정을 투명하게 코디네이션합니다.",
    heroSubtitle:
      "개인 개발자 계정의 필수 관문인 연속 14일 12명 이상 옵트인 요건을 Google 그룹스(`gootester-community@googlegroups.com`) 방식으로 안전하게 운영하고, 실제 ARM64 기기 ADB QA 진단과 프로덕션 액세스 승인 거절 해결에 필요한 버전별 근거 데이터를 체계적으로 준비하세요.",
    ctaPrimary: "14일 캠페인 시작하기 ($6–$20)",
    ctaSecondary: "4단계 진행 절차 보기",
    trustPills: [
      "12~25명의 동의 기반 실제 인간 테스터 참여",
      "Play Console 비밀번호 및 관리자 권한 공유 불필요",
      "앱당 1회 USD 정액 결제 (자동 정기구독 없음)",
      "인간 테스터 인원과 자동화 ADB QA 엄격 분리"
    ],
    plansHeading: "안드로이드 앱(`applicationId`) 기준 투명한 1회 정액 요금제",
    plansSubheading:
      "Dodo Payments를 통해 앱당 단 한 번만 USD로 결제합니다. GOOtester 서비스 기간은 결제 직후가 아니라 `gootester-community@googlegroups.com` Google 그룹 설정 검증이 완료된 시점부터 시작됩니다.",
    plans: [
      {
        tier: "basic",
        name: "Basic",
        priceUsd: "$6",
        unitLabel: "USD / 앱 (1회 결제)",
        summary: "첫 구글 플레이 비공개 테스트 트랙을 시작하는 1인 인디 개발자를 위한 기본 플랜입니다.",
        features: [
          "동의한 실제 인간 테스터 12명 목표 배정",
          "14일 서비스 운영 기간 (버퍼 일수 0일)",
          "Google 그룹(`gootester-community@googlegroups.com`) 연동 가이드 및 옵트인 URL 검증",
          "참여 이력 요약 및 프로덕션 액세스 신청 체크리스트 제공"
        ],
        ctaLabel: "Basic 선택 ($6)"
      },
      {
        tier: "standard",
        name: "Standard",
        priceUsd: "$12",
        unitLabel: "USD / 앱 (1회 결제)",
        summary: "중도 이탈을 방어하는 여유 인원과 실제 물리 안드로이드 단말기 ADB QA 진단을 함께 제공합니다.",
        features: [
          "실제 인간 테스터 15명 목표 (+3명 이탈 방지 안전 마진)",
          "14일 기본 운영 + 2일 버퍼 (총 16일 서비스 윈도우)",
          "`versionCode` 업데이트별 사용자 피드백 매핑 기록",
          "별도 물리 ARM64 기기 ADB QA 측정 (RAM PSS, Jank %, 크래시/ANR 점검)"
        ],
        ctaLabel: "Standard 선택 ($12)",
        popular: true
      },
      {
        tier: "premium",
        name: "Premium",
        priceUsd: "$20",
        unitLabel: "USD / 앱 (1회 결제)",
        summary: "다중 릴리스 피드백 증명 또는 '추가 테스트 필요' 프로덕션 액세스 승인 거절 해결을 위한 플랜입니다.",
        features: [
          "실제 인간 테스터 25명 목표 (+13명 넉넉한 이탈 방어 마진)",
          "21일 연장 운영 + 3일 버퍼 (총 24일 서비스 윈도우)",
          "다중 빌드 피드백 계보(`v1.0.0 → v1.0.1 → v1.0.2`) 및 GitHub CI 연동",
          "별도 물리 기기 ADB QA 리포트 + 우선 기술 오퍼레이션 지원"
        ],
        ctaLabel: "Premium 선택 ($20)"
      }
    ],
    stepsHeading: "계정 권한 위임 없는 투명한 4단계 비공개 테스트 워크플로우",
    steps: [
      {
        step: 1,
        title: "패키지 ID(`applicationId`) 등록 및 플랜 결제",
        detail:
          "키스토어나 Play Console 로그인 정보 없이 패키지명만 등록하고 Dodo Payments로 앱당 1회($6, $12, $20) 결제합니다."
      },
      {
        step: 2,
        title: "비공개 테스트 트랙에 `gootester-community@googlegroups.com` 그룹 연결",
        detail:
          "Play Console 비공개 테스트 -> 테스터 탭에서 Google 그룹스에 `gootester-community@googlegroups.com`을 추가하고, 전체 국가 활성화 후 게시 개요(Publishing overview)에서 검토 요청을 전송합니다."
      },
      {
        step: 3,
        title: "연속 14일 이상 실제 테스터 참여 및 `.aab` 개선 배포",
        detail:
          "설정 검증 완료 후 실제 테스터 옵트인이 시작되며 서비스 시계가 작동합니다. 테스트 기간 중 수집된 피드백을 바탕으로 2~3회 `versionCode` 업데이트를 배포합니다."
      },
      {
        step: 4,
        title: "근거 기반 프로덕션 액세스 설문 작성 및 직접 신청",
        detail:
          "별도 집계된 물리 기기 ADB QA 지표와 버전별 수정 내역을 정리하여 개발자 본인의 Play Console에서 프로덕션 액세스를 신청합니다."
      }
    ],
    comparisonHeading: "객관적 비교: GOOtester vs 기존 구글 플레이 12명 테스터 확보 방식",
    comparisonTable: {
      headers: [
        "비교 항목",
        "GOOtester ($6–$20 / 앱)",
        "품앗이(상호 테스트) 교환 앱",
        "저가 봇 / 에뮬레이터 대행",
        "지인·커뮤니티 직접 모집"
      ],
      rows: [
        [
          "비용 및 개발자 투입 시간",
          "$6–$20 1회 결제 · 초기 설정 약 15분",
          "현금 $0이나 매일 타인 앱 20개 실행에 12시간 이상 소모",
          "$5–$25 (프로덕션 거절로 14일 재진행 위험 높음)",
          "현금 $0이나 지인 독촉 및 설치 확인에 수일 소요"
        ],
        [
          "중도 이탈로 인한 14일 초기화 위험",
          "낮음 ($12/$20 플랜 기준 15~25명 배정 + 버퍼 일수)",
          "매우 높음 (본인 승인 직후 상대방 앱 대거 삭제)",
          "높음 (비정상 에뮬레이터·중복 계정 필터링 위험)",
          "중간~높음 (웹 옵트인 동의 누락 및 조기 삭제 빈발)"
        ],
        [
          "Play Console 계정 보안성",
          "안전 — `gootester-community@googlegroups.com` Google 그룹만 연결",
          "개인 스마트폰에 검증 안 된 외부 앱 다수 설치 필요",
          "콘솔 관리자 권한 요구 시 연관 계정 정지(Associated Ban) 위험",
          "안전하나 출시 전 아이디어·빌드 외부 노출 부담"
        ],
        [
          "프로덕션 액세스 승인 보장 여부",
          "투명 고지: 승인 여부는 오직 Google Play만 결정",
          "보장 없음",
          "허위 '100% 승인 보장' 문구 남발 (정책 위반 신호)",
          "보장 없음"
        ]
      ]
    },
    faqsHeading: "구글 플레이 비공개 테스트 12명 14일 자주 묻는 질문(FAQ)",
    faqs: [
      {
        question: "구글 플레이 비공개 테스트 인원 기준이 20명에서 12명으로 변경되었나요?",
        answer:
          "네. 2023년 11월 13일 이후 생성된 개인(Personal) 개발자 계정에 적용되던 기존 20명 요건이 완화되어, 현재는 비공개 테스트 트랙에서 최소 12명의 테스터가 14일 연속 옵트인 상태를 유지하면 프로덕션 액세스 신청 버튼이 활성화됩니다."
      },
      {
        question: "Play Console 로그인 계정이나 사용자 및 권한 초대가 필요한가요?",
        answer:
          "절대 필요하지 않습니다. 외부 업체에 Play Console 권한을 부여하면 연관 계정 정지 위험이 발생합니다. GOOtester는 비공개 테스트 트랙에 `gootester-community@googlegroups.com` Google 그룹 주소만 등록하므로 제어권이 100% 개발자에게 유지됩니다."
      },
      {
        question: "GOOtester를 이용하면 프로덕션 액세스 승인이 100% 보장되나요?",
        answer:
          "아니요. 앱 품질, 정책 준수 여부, 테스트 참여도, 설문 답변을 종합 심사하여 프로덕션 액세스를 승인하거나 거절하는 권한은 전적으로 Google LLC에 있습니다. 당사는 검증 가능한 테스터 운영과 근거 정리를 지원하며 허위 보장을 하지 않습니다."
      },
      {
        question: "물리 기기 자동화 ADB QA 실행 건수도 12명 인간 테스터 수에 포함되나요?",
        answer:
          "절대 포함되지 않습니다. Standard($12) 및 Premium($20) 플랜의 실제 ARM64 스마트폰 ADB QA 진단(RAM PSS, 프레임 버벅임 `gfxinfo`, 크래시/ANR 검사)은 별도의 Automated QA 패널에서만 집계되며 인간 테스터 정원과 철저히 분리됩니다."
      },
      {
        question: "'테스트가 더 필요함(More testing required)'으로 프로덕션 승인이 거절되면 어떻게 해결하나요?",
        answer:
          "기존 `applicationId`를 삭제하지 마세요. Standard(15명·16일) 또는 Premium(25명·24일)처럼 이탈 여유분이 있는 구성으로 2차 주기를 진행하면서 실제 피드백을 반영한 `.aab` 업데이트(`versionCode` 증가)를 2~3회 배포하고, 재신청 설문에 구체적인 수정 로그를 기재하세요."
      }
    ],
    disclaimer:
      "투명성 고지: GOOtester는 독립적인 안드로이드 비공개 테스트 코디네이션 및 QA 플랫폼이며 Google LLC와 제휴·소속 관계가 아닙니다. 공식 연속 일수 산정과 프로덕션 액세스 승인 여부는 오직 Google Play가 단독으로 결정합니다. 당사는 허위 Play 스토어 별점이나 가짜 리뷰를 절대 판매하지 않습니다."
  },
  ja: {
    langCode: "ja",
    hreflang: "ja",
    ogLocale: "ja_JP",
    nativeName: "日本語",
    canonicalPath: "/ja",
    metaTitle:
      "Google Play クローズドテスト 12人 14日間 & 製品版アクセス準備 ($6–$20) — GOOtester",
    metaDescription:
      "Google Play クローズドテスト 12人 14日間の連続オプトイン要件達成と製品版アクセス申請 却下対策を支援。Googleグループ連携（gootester-community@googlegroups.com）で1アプリ買い切り$6・$12・$20、権限共有は一切不要です。",
    eyebrow: "1アプリ買い切り Google Play クローズドテスト · 12〜25人の実在テスター",
    heroTitle: "開発に集中してください。Google Play クローズドテスト 12人 14日間の運用を着実に支援します。",
    heroSubtitle:
      "個人デベロッパーアカウント必須の「12人以上・連続14日間オプトイン」要件を Google グループ（`gootester-community@googlegroups.com`）連携で安全に進行。実機 ARM64 ADB QA 診断を人間テスター枠と厳格に分離し、製品版アクセス申請や却下対策に必要な証跡を整えます。",
    ctaPrimary: "14日間キャンペーンを開始 ($6–$20)",
    ctaSecondary: "4ステップの手順を見る",
    trustPills: [
      "同意済みの実在Androidテスター12〜25人を編成",
      "Play Consoleのパスワード・管理者権限の共有不要",
      "1アプリごとのUSD買い切り決済（月額課金なし）",
      "人間テスター数と自動実機ADB QAを厳格に分離記録"
    ],
    plansHeading: "Androidアプリ（`applicationId`）単位の明朗な買い切り料金",
    plansSubheading:
      "Dodo Payments による1回限りのUSD決済です。GOOtesterのサービス期間は決済時点ではなく、Play Console上の `gootester-community@googlegroups.com` 設定確認が完了した時点から開始されます。",
    plans: [
      {
        tier: "basic",
        name: "Basic",
        priceUsd: "$6",
        unitLabel: "USD / アプリ（買い切り）",
        summary: "初めてクローズドテストトラックを公開する個人・インディー開発者向けの基本プランです。",
        features: [
          "同意済みの実在人間テスター12人目標",
          "14日間のサービス運用枠（バッファ日数0日）",
          "Googleグループ（`gootester-community@googlegroups.com`）設定ガイドとオプトインURL検証",
          "参加進捗サマリーおよび製品版アクセス申請チェックリスト"
        ],
        ctaLabel: "Basicを選択 ($6)"
      },
      {
        tier: "standard",
        name: "Standard",
        priceUsd: "$12",
        unitLabel: "USD / アプリ（買い切り）",
        summary: "途中離脱に備える安全マージンと、実機ARM64端末でのADB QA診断をセットにした定番プランです。",
        features: [
          "同意済みの実在人間テスター15人目標（+3人の離脱防止マージン）",
          "14日間運用 + バッファ2日間（合計16日間ウィンドウ）",
          "`versionCode` ごとのフィードバック紐付け管理",
          "別枠の実機ARM64 ADB QA計測（RAM PSS、Jank %、クラッシュ/ANR検証）"
        ],
        ctaLabel: "Standardを選択 ($12)",
        popular: true
      },
      {
        tier: "premium",
        name: "Premium",
        priceUsd: "$20",
        unitLabel: "USD / アプリ（買い切り）",
        summary: "複数回のビルド改善記録や、「さらにテストが必要」による製品版アクセス申請 却下対策に最適です。",
        features: [
          "同意済みの実在人間テスター25人目標（+13人の高安全マージン）",
          "21日間延長運用 + バッファ3日間（合計24日間ウィンドウ）",
          "複数リリース改善履歴（`v1.0.0 → v1.0.1 → v1.0.2`）とGitHub CI連携",
          "別枠の実機ADB QAテレメトリ + 優先オペレーションサポート"
        ],
        ctaLabel: "Premiumを選択 ($20)"
      }
    ],
    stepsHeading: "権限譲渡ゼロで完結する透明な4ステップ運用フロー",
    steps: [
      {
        step: 1,
        title: "パッケージ名（`applicationId`）の登録とプラン決済",
        detail:
          "署名鍵やPlay Consoleのログイン情報を渡すことなくパッケージIDを登録し、Dodo Paymentsで1回のみ（$6 / $12 / $20）決済します。"
      },
      {
        step: 2,
        title: "クローズドテストに `gootester-community@googlegroups.com` を設定",
        detail:
          "Play Consoleの「クローズドテスト -> テスター」でGoogleグループ `gootester-community@googlegroups.com` を登録し、すべての国・地域を有効化して「公開の概要」から審査へ送信します。"
      },
      {
        step: 3,
        title: "14日間以上の実在テスター参加と `.aab` 改善更新",
        detail:
          "設定確認後に初めてサービス時計が開始されます。期間中に寄せられたUI・挙動の指摘をもとに、2〜3回の `.aab` アップデートを配信します。"
      },
      {
        step: 4,
        title: "証跡に基づく製品版アクセス申請フォームの作成・提出",
        detail:
          "人間テスターのフィードバック履歴と別枠の実機ADB QA診断結果を整理し、ご自身のPlay Consoleから製品版アクセスを申請します。"
      }
    ],
    comparisonHeading: "客観比較：GOOtester と他のクローズドテスト12人確保手段",
    comparisonTable: {
      headers: [
        "比較項目",
        "GOOtester ($6–$20 / アプリ)",
        "相互テスト（Test-for-Test）交換アプリ",
        "安価なBot・エミュレータ代行",
        "SNS・知人への個別依頼"
      ],
      rows: [
        [
          "費用と開発者の作業負担",
          "$6–$20買い切り・初期設定は約15分",
          "現金$0だが毎日20本以上の他者アプリ起動で12時間超を消費",
          "$5–$25（審査却下による14日間やり直しリスク大）",
          "現金$0だが声掛けとインストール確認に数日かかる"
        ],
        [
          "途中離脱で12人未満に割れるリスク",
          "低い（$12/$20プランは15〜25人編成＋バッファ日数付き）",
          "極めて高い（自分の承認後に相手アプリを一斉削除しがち）",
          "高い（不正アカウント・仮想端末がPlay側で除外される）",
          "中〜高（Webオプトイン未完了や誤アンインストールが多発）"
        ],
        [
          "Play Consoleアカウントの安全性",
          "安全 — `gootester-community@googlegroups.com` グループ連携のみ",
          "私用端末に未検証アプリを多数入れるセキュリティ懸念",
          "コンソール権限付与を求められると関連BANの重大リスク",
          "安全だが公開前の企画・画面をSNSに晒す必要がある"
        ],
        [
          "製品版アクセス承認の保証有無",
          "誠実な明示：承認可否はGoogle Playのみが決定",
          "保証なし",
          "虚偽の「100%承認保証」を謳う業者が多い（要注意）",
          "保証なし"
        ]
      ]
    },
    faqsHeading: "Google Play クローズドテスト 12人・14日間に関するよくある質問",
    faqs: [
      {
        question: "Google Playのクローズドテスト要件は20人から12人に緩和されましたか？",
        answer:
          "はい。2023年11月13日以降に作成された個人デベロッパーアカウント向けの要件は、当初の20人から「少なくとも12人のテスターが連続14日間クローズドテストにオプトインしていること」へ改定されています。"
      },
      {
        question: "Play Consoleのログイン情報や「ユーザーと権限」への招待は必要ですか？",
        answer:
          "一切不要です。第三者にPlay Consoleの権限を付与すると関連アカウント停止（Associated Ban）の危険があります。GOOtesterでは `gootester-community@googlegroups.com` をテスター用Googleグループに設定するだけで完結します。"
      },
      {
        question: "GOOtesterを使えば製品版アクセスの承認は100%保証されますか？",
        answer:
          "いいえ。アプリの品質、ポリシー準拠、テスト実績、申請回答を審査し製品版アクセスを承認するかどうかはGoogle LLCのみが決定します。当社は透明な運用体制と技術証跡の整理を提供し、虚偽の保証は一切行いません。"
      },
      {
        question: "実機での自動ADB QAテストも12人の人間テスター数にカウントされますか？",
        answer:
          "決してカウントされません。Standard（$12）およびPremium（$20）で実行する実機ARM64端末の自動ADB QA（RAM PSS、フレーム落ち率 `gfxinfo`、クラッシュ/ANR検証）は専用パネルに分離記録され、人間テスター枠とは完全に区別されます。"
      },
      {
        question: "「さらにテストが必要（More testing required）」で申請が却下された場合の対策は？",
        answer:
          "既存の `applicationId` を削除せずそのまま維持してください。Standard（15人・16日間）やPremium（25人・24日間）で離脱マージンを確保して第2サイクルを実施し、期間中に具体的な不具合修正を含む `.aab` 更新を2〜3回配信したうえで、`versionCode` ごとの改善内容を再申請フォームに明記してください。"
      }
    ],
    disclaimer:
      "透明性に関する免責事項：GOOtesterは独立したAndroidクローズドテスト調整およびQAプラットフォームであり、Google LLCとの提携・資本関係はありません。公式の日数カウントおよび製品版アクセスの承認可否はGoogle Playのみが決定します。サクラレビューやPlayストア評価の販売は一切行いません。"
  },
  de: {
    langCode: "de",
    hreflang: "de",
    ogLocale: "de_DE",
    nativeName: "Deutsch",
    canonicalPath: "/de",
    metaTitle:
      "Google Play geschlossener Test: 12 Tester für 14 Tage ($6–$20) — GOOtester",
    metaDescription:
      "Google Play geschlossener Test 12 Tester 14 Tage koordinieren ($6, $12, $20 einmalig pro App) und Produktionszugang abgelehnt sicher lösen.",
    eyebrow: "Einmalzahlung pro App · Google Play Geschlossener Test · 12–25 echte Tester",
    heroTitle: "Sie entwickeln Ihre Android-App. Wir koordinieren den geschlossenen 14-Tage-Test.",
    heroSubtitle:
      "Erfüllen Sie die Pflichtvorgabe für persönliche Play-Console-Konten (mindestens 12 aktive Tester über 14 aufeinanderfolgende Tage) sicher per Google Group (`gootester-community@googlegroups.com`) – mit strikt getrennter ARM64-Echtgerät-ADB-QA und sauberer Dokumentation, falls Ihr Produktionszugang abgelehnt wurde.",
    ctaPrimary: "14-Tage-Kampagne starten ($6–$20)",
    ctaSecondary: "4-Schritte-Ablauf ansehen",
    trustPills: [
      "12–25 echte, eingewilligte menschliche Android-Tester",
      "Kein Teilen von Play-Console-Passwörtern oder Admin-Rechten",
      "Einmalige USD-Zahlung pro App (kein Abonnement)",
      "Menschliche Tester & automatische ADB-QA strikt getrennt"
    ],
    plansHeading: "Transparente Einmalpreise pro Android-App (`applicationId`)",
    plansSubheading:
      "Zahlen Sie nur einmalig in USD über Dodo Payments. Die GOOtester-Serviceuhr startet erst nach verifizierter Einrichtung der Google Group `gootester-community@googlegroups.com` – niemals bereits beim Checkout.",
    plans: [
      {
        tier: "basic",
        name: "Basic",
        priceUsd: "$6",
        unitLabel: "USD / App (einmalig)",
        summary: "Solider Einstieg für Solo-Entwickler beim ersten geschlossenen Test-Track.",
        features: [
          "Zielgröße von 12 echten eingewilligten menschlichen Testern",
          "14 Tage Service-Zeitfenster (0 Puffertage)",
          "Google-Group-Einrichtungsleitfaden (`gootester-community@googlegroups.com`) & Opt-in-URL-Prüfung",
          "Teilnahme-Nachweisübersicht & Checkliste für den Produktionszugang"
        ],
        ctaLabel: "Basic wählen ($6)"
      },
      {
        tier: "standard",
        name: "Standard",
        priceUsd: "$12",
        unitLabel: "USD / App (einmalig)",
        summary: "Ausfallpuffer gegen Tester-Abbrüche plus separate ADB-Hardware-QA auf echten ARM64-Geräten.",
        features: [
          "Zielgröße von 15 echten menschlichen Testern (+3 Ausfall-Reserve)",
          "14 Servicetage + 2 Puffertage (insgesamt 16 Tage Laufzeit)",
          "Versionsgebundene Feedback-Erfassung je `versionCode`",
          "Separate physische ARM64-ADB-QA (RAM PSS, Frame-Jank %, Crash/ANR-Prüfung)"
        ],
        ctaLabel: "Standard wählen ($12)",
        popular: true
      },
      {
        tier: "premium",
        name: "Premium",
        priceUsd: "$20",
        unitLabel: "USD / App (einmalig)",
        summary: "Maximale Sicherheitsreserve für Multi-Release-Zyklen oder nachdem der Produktionszugang abgelehnt wurde.",
        features: [
          "Zielgröße von 25 echten menschlichen Testern (+13 breite Reserve)",
          "21 erweiterte Servicetage + 3 Puffertage (insgesamt 24 Tage Laufzeit)",
          "Mehrstufige Release-Historie (`v1.0.0 → v1.0.1 → v1.0.2`) & GitHub-CI-Anbindung",
          "Separate Echtgerät-ADB-QA-Telemetrie + priorisierter Operations-Support"
        ],
        ctaLabel: "Premium wählen ($20)"
      }
    ],
    stepsHeading: "Transparenter 4-Schritte-Workflow ohne Kontozugriff durch Dritte",
    steps: [
      {
        step: 1,
        title: "Paketnamen (`applicationId`) anlegen & Tarif einmalig buchen",
        detail:
          "Hinterlegen Sie lediglich Ihre Paket-ID ohne Upload-Keystore oder Play-Console-Login und zahlen Sie einmalig ($6, $12 oder $20 USD) via Dodo Payments."
      },
      {
        step: 2,
        title: "Google Group `gootester-community@googlegroups.com` im geschlossenen Track aktivieren",
        detail:
          "Fügen Sie `gootester-community@googlegroups.com` unter Geschlossener Test -> Tester hinzu, schalten Sie alle Länder/Regionen frei und senden Sie ausstehende Änderungen in der Veröffentlichungsübersicht zur Prüfung."
      },
      {
        step: 3,
        title: "14+ Tage kontinuierliche Teilnahme & iterative `.aab`-Updates",
        detail:
          "Unsere Serviceuhr startet erst nach erfolgreicher Konfigurationsprüfung. Veröffentlichen Sie während des Laufs 2–3 fehlerbehebende `.aab`-Releases anhand des gemeldeten Tester-Feedbacks."
      },
      {
        step: 4,
        title: "Produktionszugang faktenbasiert in Ihrer Play Console beantragen",
        detail:
          "Nutzen Sie die dokumentierten `versionCode`-Changelogs und separaten ADB-Stabilitätsdaten, um die drei Pflichtfragen im Antrag auf Produktionszugang präzise zu beantworten."
      }
    ],
    comparisonHeading: "Objektiver Vergleich: GOOtester vs. andere Wege zu 12 Play-Console-Testern",
    comparisonTable: {
      headers: [
        "Vergleichskriterium",
        "GOOtester ($6–$20 / App)",
        "Gegenseitige Test-for-Test-Apps",
        "Billige Emulator- / Bot-Anbieter",
        "Manuelle Suche (Reddit / Bekannte)"
      ],
      rows: [
        [
          "Kosten & eigener Zeitaufwand",
          "$6–$20 einmalig · ca. 15 Min. Einrichtung",
          "$0 Geld, aber >12 Std. tägliches Öffnen fremder Apps",
          "$5–$25 (hohes Ablehnungs- und Zeitverlustrisiko)",
          "$0 Geld, aber tagelanges Nachfassen bei Kontakten"
        ],
        [
          "Risiko unter 12 Tester zu fallen",
          "Niedrig (15–25 Tester + Puffertage in Standard/Premium)",
          "Sehr hoch (Teilnehmer deinstallieren sofort nach eigener Freigabe)",
          "Hoch (Bot- und Klon-Konten werden von Google herausgefiltert)",
          "Mittel bis hoch (Freunde vergessen den Web-Opt-in-Schritt)"
        ],
        [
          "Sicherheit Ihres Play-Console-Kontos",
          "100 % isoliert — nur Google Group `gootester-community@googlegroups.com`",
          "Installation Dutzender ungeprüfter Apps auf dem eigenen Smartphone",
          "Gefahr von Associated Account Bans bei gefordertem Admin-Zugang",
          "Sicher, aber vorzeitige Veröffentlichung Ihrer App-Idee in Foren"
        ],
        [
          "Garantie auf Produktionszugang",
          "Ehrlich: Allein Google Play entscheidet über die Freigabe",
          "Keine",
          "Unseriöse ‚100 % Genehmigungsgarantie‘-Versprechen (Warnzeichen)",
          "Keine"
        ]
      ]
    },
    faqsHeading: "Häufige Fragen zum Google Play geschlossenen Test (12 Tester / 14 Tage)",
    faqs: [
      {
        question: "Hat Google Play die Pflichtanzahl von 20 auf 12 Tester reduziert?",
        answer:
          "Ja. Für persönliche Entwicklerkonten, die nach dem 13. November 2023 erstellt wurden, verlangt Google Play mindestens 12 aktiv per Opt-in angemeldete Tester über 14 aufeinanderfolgende Tage in einem geschlossenen Test-Track."
      },
      {
        question: "Muss ich mein Play-Console-Passwort teilen oder Admin-Berechtigungen vergeben?",
        answer:
          "Nein, niemals. Fremde Nutzer unter ‚Nutzer und Berechtigungen‘ einzuladen, setzt Ihr Konto dem Risiko verknüpfter Kontosperrungen aus. Bei GOOtester hinterlegen Sie ausschließlich die Google Group `gootester-community@googlegroups.com`."
      },
      {
        question: "Garantiert GOOtester die Genehmigung des Produktionszugangs?",
        answer:
          "Nein. Ausschließlich Google LLC prüft Ihre App, Richtlinienkonformität, Tester-Aktivität und Antragsantworten und entscheidet über den Produktionszugang. Wir liefern nachvollziehbare Koordination und Evidenzberichte ohne falsche Garantien."
      },
      {
        question: "Zählen automatisierte ADB-QA-Läufe auf Echtgeräten zu den 12 menschlichen Testern?",
        answer:
          "Auf keinen Fall. Unsere automatisierte Hardware-QA auf physischen ARM64-Telefonen (RAM PSS, `gfxinfo` Frame-Jank, Crash/ANR-Prüfung in Standard & Premium) wird strikt getrennt geführt und niemals als menschlicher Tester gezählt."
      },
      {
        question: "Was tun, wenn mein Produktionszugang abgelehnt wurde (‚Weitere Tests erforderlich‘)?",
        answer:
          "Löschen Sie keinesfalls Ihre bestehende `applicationId`. Starten Sie Zyklus 2 mit höherer Sicherheitsreserve (Standard mit 15 Testern/16 Tagen oder Premium mit 25 Testern/24 Tagen), veröffentlichen Sie 2–3 echte `.aab`-Bugfix-Versionen und belegen Sie diese `versionCode`-Änderungen konkret im Neuantrag."
      }
    ],
    disclaimer:
      "Transparenzhinweis: GOOtester ist eine unabhängige Plattform für Android-Testkoordination und QA und steht in keiner Verbindung zu Google LLC. Offizielle Tageszähler und Entscheidungen über den Produktionszugang liegen allein bei Google Play. Wir verkaufen niemals gefälschte Play-Store-Bewertungen oder Rezensionen."
  },
  fr: {
    langCode: "fr",
    hreflang: "fr",
    ogLocale: "fr_FR",
    nativeName: "Français",
    canonicalPath: "/fr",
    metaTitle:
      "Test fermé Google Play : 12 testeurs pendant 14 jours ($6–$20) — GOOtester",
    metaDescription:
      "Test fermé Google Play 12 testeurs 14 jours ($6, $12, $20 paiement unique par app) : vrais testeurs humains et correction accès à la production refusé.",
    eyebrow: "Paiement unique par application · Test fermé Google Play · 12 à 25 vrais testeurs",
    heroTitle: "Concentrez-vous sur votre code. Nous coordonnons votre test fermé Google Play de 14 jours.",
    heroSubtitle:
      "Validez l'exigence des comptes développeurs personnels (au moins 12 testeurs inscrits en continu durant 14 jours consécutifs) via Google Groups (`gootester-community@googlegroups.com`), avec télémétrie ADB QA sur vrais smartphones ARM64 strictement séparée et preuves structurées si votre accès à la production a été refusé.",
    ctaPrimary: "Lancer la campagne 14 jours ($6–$20)",
    ctaSecondary: "Voir le processus en 4 étapes",
    trustPills: [
      "12 à 25 vrais testeurs humains Android consentants",
      "Aucun partage de mot de passe ou d'accès Play Console",
      "Paiement unique en USD par application (sans abonnement)",
      "Testeurs humains et QA ADB automatisée strictement séparés"
    ],
    plansHeading: "Tarification unique et transparente par application Android (`applicationId`)",
    plansSubheading:
      "Réglez une seule fois en USD via Dodo Payments. L'horloge de service GOOtester ne démarre jamais au paiement, mais uniquement après vérification de la configuration du groupe `gootester-community@googlegroups.com`.",
    plans: [
      {
        tier: "basic",
        name: "Basic",
        priceUsd: "$6",
        unitLabel: "USD / app (paiement unique)",
        summary: "L'essentiel pour les développeurs indépendants qui lancent leur premier canal de test fermé.",
        features: [
          "Cible de 12 vrais testeurs humains consentants",
          "Fenêtre de service de 14 jours (0 jour tampon)",
          "Guide d'intégration Google Group (`gootester-community@googlegroups.com`) et validation de l'URL d'opt-in",
          "Synthèse de continuité et checklist de demande d'accès à la production"
        ],
        ctaLabel: "Choisir Basic ($6)"
      },
      {
        tier: "standard",
        name: "Standard",
        priceUsd: "$12",
        unitLabel: "USD / app (paiement unique)",
        summary: "Marge de sécurité contre les désistements et audit matériel ADB QA séparé sur appareil physique.",
        features: [
          "Cible de 15 vrais testeurs humains (+3 de marge anti-attrition)",
          "14 jours de service + 2 jours tampons (16 jours au total)",
          "Suivi des retours utilisateurs rattachés à chaque `versionCode`",
          "Audit ADB QA séparé sur téléphone ARM64 réel (RAM PSS, Jank %, 0 crash/ANR)"
        ],
        ctaLabel: "Choisir Standard ($12)",
        popular: true
      },
      {
        tier: "premium",
        name: "Premium",
        priceUsd: "$20",
        unitLabel: "USD / app (paiement unique)",
        summary: "Conçu pour les cycles multi-versions ou pour rebondir après un accès à la production refusé.",
        features: [
          "Cible de 25 vrais testeurs humains (+13 de marge haute sécurité)",
          "21 jours de service étendus + 3 jours tampons (24 jours au total)",
          "Traçabilité multi-releases (`v1.0.0 → v1.0.1 → v1.0.2`) et pont CI GitHub Actions",
          "Télémétrie ADB QA matérielle séparée + support opérationnel prioritaire"
        ],
        ctaLabel: "Choisir Premium ($20)"
      }
    ],
    stepsHeading: "Un flux transparent en 4 étapes sans jamais déléguer vos accès",
    steps: [
      {
        step: 1,
        title: "Enregistrez votre `applicationId` et choisissez votre forfait",
        detail:
          "Renseignez uniquement l'identifiant du package sans livrer votre keystore ni vos identifiants Play Console, puis effectuez un paiement unique ($6, $12 ou $20 USD) via Dodo Payments."
      },
      {
        step: 2,
        title: "Ajoutez `gootester-community@googlegroups.com` à votre canal de test fermé",
        detail:
          "Dans Play Console -> Test fermé -> Testeurs, sélectionnez Google Groups avec `gootester-community@googlegroups.com`, activez tous les pays/régions et soumettez les modifications dans l'Aperçu de la publication."
      },
      {
        step: 3,
        title: "Suivez 14+ jours d'opt-in continu et publiez vos correctifs `.aab`",
        detail:
          "Le décompte GOOtester démarre après vérification technique du canal. Déployez 2 à 3 mises à jour `.aab` durant la période pour corriger les retours concrets des testeurs."
      },
      {
        step: 4,
        title: "Soumettez votre demande d'accès à la production avec preuves",
        detail:
          "Appuyez-vous sur l'historique des `versionCode` corrigés et le rapport ADB QA séparé pour rédiger des réponses précises aux 3 questions obligatoires dans votre Play Console."
      }
    ],
    comparisonHeading: "Comparatif objectif : GOOtester face aux autres solutions pour 12 testeurs",
    comparisonTable: {
      headers: [
        "Critère d'évaluation",
        "GOOtester ($6–$20 / app)",
        "Applications d'échange « Test-for-Test »",
        "Fermes de bots / émulateurs low-cost",
        "Recrutement manuel (Reddit / proches)"
      ],
      rows: [
        [
          "Budget et temps développeur",
          "$6–$20 paiement unique · ~15 min de mise en place",
          "$0 mais >12 h passées à ouvrir 20+ apps tierces chaque jour",
          "$5–$25 (fort risque de refus et perte de 14 jours)",
          "$0 mais plusieurs jours de relances individuelles"
        ],
        [
          "Risque de chute sous 12 testeurs",
          "Faible (15 à 25 testeurs + jours tampons en Standard/Premium)",
          "Très élevé (désinstallations massives dès validation obtenue)",
          "Élevé (comptes dupliqués ou émulés invalidés par Google)",
          "Moyen à élevé (oubli fréquent du lien web d'opt-in)"
        ],
        [
          "Sécurité du compte Play Console",
          "Maximale — uniquement le Google Group `gootester-community@googlegroups.com`",
          "Obligation d'installer des dizaines d'APK/AAB inconnus sur son téléphone",
          "Danger critique de bannissement associé si accès admin demandé",
          "Sûr, mais exposition publique prématurée de votre concept"
        ],
        [
          "Garantie d'accès à la production",
          "Honnête : seul Google Play décide de l'approbation finale",
          "Aucune",
          "Fausses promesses « 100 % garanti » (signal d'alerte majeur)",
          "Aucune"
        ]
      ]
    },
    faqsHeading: "Questions fréquentes sur le test fermé Google Play (12 testeurs / 14 jours)",
    faqs: [
      {
        question: "Google Play a-t-il abaissé la règle de 20 testeurs à 12 testeurs ?",
        answer:
          "Oui. Pour les comptes développeurs personnels créés après le 13 novembre 2023, le seuil minimal obligatoire est désormais d'au moins 12 testeurs ayant accepté l'opt-in sur un canal de test fermé de manière ininterrompue pendant 14 jours consécutifs."
      },
      {
        question: "Dois-je partager mes identifiants Play Console ou inviter un administrateur ?",
        answer:
          "Jamais. Inviter un tiers dans « Utilisateurs et autorisations » expose votre compte aux fermetures par association (Associated Account Ban). Avec GOOtester, vous ajoutez simplement le Google Group `gootester-community@googlegroups.com`."
      },
      {
        question: "GOOtester garantit-il l'approbation de l'accès à la production ?",
        answer:
          "Non. Seul Google LLC évalue votre application, sa conformité aux règles, l'engagement réel durant le test et vos réponses au questionnaire pour accorder ou refuser l'accès à la production."
      },
      {
        question: "Les tests automatisés ADB QA sur mobile réel comptent-ils parmi les 12 testeurs humains ?",
        answer:
          "Absolument pas. Les diagnostics matériels automatisés via ADB sur téléphones ARM64 (RAM PSS, saccades `gfxinfo`, détection crash/ANR inclus dans Standard et Premium) sont isolés dans un panneau distinct et ne sont jamais comptabilisés comme testeurs humains."
      },
      {
        question: "Que faire si j'ai reçu « Accès à la production refusé : tests supplémentaires requis » ?",
        answer:
          "Ne supprimez surtout pas votre `applicationId`. Relancez un Cycle 2 sur le même package avec une marge de sécurité (Standard 15 testeurs/16j ou Premium 25 testeurs/24j), publiez 2 à 3 mises à jour `.aab` corrigeant des retours réels et détaillez chaque `versionCode` dans le formulaire."
      }
    ],
    disclaimer:
      "Avis de transparence : GOOtester est une plateforme indépendante de coordination de tests fermés Android et de QA, non affiliée à Google LLC. Les compteurs officiels et les décisions d'accès à la production relèvent exclusivement de Google Play. Nous ne vendons jamais de faux avis ou notes sur le Play Store."
  },
  hi: {
    langCode: "hi",
    hreflang: "hi",
    ogLocale: "hi_IN",
    nativeName: "हिन्दी",
    canonicalPath: "/hi",
    metaTitle:
      "Google Play Closed Testing 12 Testers 14 Days सेवा ($6–$20) — GOOtester",
    metaDescription:
      "Google Play Closed Testing 12 Testers 14 Days पूरा करने और Production Access Rejection Fix हेतु 12–25 असली Android टेस्टर्स ($6, $12, $20 वन-टाइम)।",
    eyebrow: "प्रति ऐप वन-टाइम पेमेंट · Google Play Closed Testing · 12–25 असली मानव टेस्टर्स",
    heroTitle: "आप अपना Android ऐप बनाएं। 14-दिन की Closed Testing का समन्वय हम संभालेंगे।",
    heroSubtitle:
      "Personal Play Console अकाउंट की 'लगातार 14 दिनों तक 12 सक्रिय टेस्टर्स' आवश्यकता को Google Group (`gootester-community@googlegroups.com`) के ज़रिए सुरक्षित रूप से पूरा करें, असली ARM64 फ़ोन पर अलग ADB QA रिपोर्ट पाएं और Production Access आवेदन के लिए ठोस साक्ष्य तैयार करें।",
    ctaPrimary: "14-दिन का कैंपेन शुरू करें ($6–$20)",
    ctaSecondary: "4-स्टेप प्रक्रिया देखें",
    trustPills: [
      "12–25 सहमति-प्राप्त असली मानव Android टेस्टर्स",
      "Play Console पासवर्ड या एडमिन एक्सेस देने की ज़रूरत नहीं",
      "प्रति ऐप एक बार USD भुगतान (कोई मासिक सब्सक्रिप्शन नहीं)",
      "मानव टेस्टर्स और ऑटोमेटेड ADB QA पूरी तरह अलग ट्रैक होते हैं"
    ],
    plansHeading: "प्रति Android ऐप (`applicationId`) पारदर्शी वन-टाइम प्लान्स",
    plansSubheading:
      "Dodo Payments के माध्यम से प्रति ऐप केवल एक बार USD में भुगतान करें। GOOtester की सर्विस घड़ी पेमेंट के समय नहीं, बल्कि `gootester-community@googlegroups.com` Google Group सेटअप सत्यापित होने के बाद शुरू होती है।",
    plans: [
      {
        tier: "basic",
        name: "Basic",
        priceUsd: "$6",
        unitLabel: "USD / ऐप (वन-टाइम)",
        summary: "पहली बार Closed Testing ट्रैक शुरू करने वाले इंडी डेवलपर्स के लिए सटीक शुरुआती प्लान।",
        features: [
          "12 सहमति-प्राप्त असली मानव टेस्टर्स का लक्ष्य",
          "14-दिन की सेवा अवधि (0 बफ़र दिन)",
          "Google Group (`gootester-community@googlegroups.com`) सेटअप गाइड और Opt-in URL सत्यापन",
          "टेस्टिंग निरंतरता सारांश और Production Access चेकलिस्ट"
        ],
        ctaLabel: "Basic चुनें ($6)"
      },
      {
        tier: "standard",
        name: "Standard",
        priceUsd: "$12",
        unitLabel: "USD / ऐप (वन-टाइम)",
        summary: "ड्रॉपआउट से सुरक्षा मार्जिन और असली ARM64 डिवाइस पर अलग ADB हार्डवेयर QA डायग्नोस्टिक्स।",
        features: [
          "15 असली मानव टेस्टर्स का लक्ष्य (+3 ड्रॉपआउट सुरक्षा मार्जिन)",
          "14 सेवा दिन + 2 बफ़र दिन (कुल 16 दिन की विंडो)",
          "प्रत्येक `versionCode` रिलीज़ से जुड़ा यूज़र फ़ीडबैक लॉग",
          "अलग फ़िज़िकल ARM64 डिवाइस ADB QA (RAM PSS, Jank %, 0 Crash/ANR जांच)"
        ],
        ctaLabel: "Standard चुनें ($12)",
        popular: true
      },
      {
        tier: "premium",
        name: "Premium",
        priceUsd: "$20",
        unitLabel: "USD / ऐप (वन-टाइम)",
        summary: "मल्टी-रिलीज़ अपडेट्स या 'More testing required' Production Access Rejection Fix के लिए सर्वोत्तम प्लान।",
        features: [
          "25 असली मानव टेस्टर्स का लक्ष्य (+13 उच्च सुरक्षा मार्जिन)",
          "21 विस्तारित सेवा दिन + 3 बफ़र दिन (कुल 24 दिन की विंडो)",
          "मल्टी-रिलीज़ सुधार इतिहास (`v1.0.0 → v1.0.1 → v1.0.2`) और GitHub CI ब्रिज",
          "अलग फ़िज़िकल डिवाइस ADB QA टेलीमेट्री + प्राथमिकता ऑपरेशंस सहायता"
        ],
        ctaLabel: "Premium चुनें ($20)"
      }
    ],
    stepsHeading: "बिना अकाउंट एक्सेस साझा किए 4-स्टेप पारदर्शी वर्कफ़्लो",
    steps: [
      {
        step: 1,
        title: "अपना `applicationId` दर्ज करें और प्लान चुनें",
        detail:
          "बिना किसी कीस्टोर या Play Console पासवर्ड के केवल पैकेज नाम जोड़ें और Dodo Payments से एक बार ($6, $12 या $20 USD) भुगतान करें।"
      },
      {
        step: 2,
        title: "Closed Testing ट्रैक में `gootester-community@googlegroups.com` जोड़ें",
        detail:
          "Play Console -> Closed testing -> Testers में Google Groups चुनकर `gootester-community@googlegroups.com` डालें, सभी देश (Countries/regions) सक्षम करें और Publishing overview में बदलाव रिव्यू के लिए भेजें।"
      },
      {
        step: 3,
        title: "14+ दिनों की निरंतर भागीदारी और `.aab` बग-फ़िक्स अपडेट्स",
        detail:
          "ट्रैक सत्यापित होने के बाद ही हमारी सर्विस घड़ी शुरू होती है। टेस्टर्स के फ़ीडबैक के आधार पर 2–3 नए `.aab` (`versionCode`) अपडेट्स रोलआउट करें।"
      },
      {
        step: 4,
        title: "ठोस प्रमाण के साथ Production Access के लिए आवेदन करें",
        detail:
          "`versionCode` सुधार विवरण और अलग ADB QA स्थिरता डेटा के साथ अपने Play Console से Production Access प्रश्नावली सबमिट करें।"
      }
    ],
    comparisonHeading: "वस्तुनिष्ठ तुलना: GOOtester बनाम अन्य 12-टेस्टर विकल्प",
    comparisonTable: {
      headers: [
        "मूल्यांकन मानदंड",
        "GOOtester ($6–$20 / ऐप)",
        "Test-for-Test एक्सचेंज ऐप्स",
        "सस्ते Bot / Emulator विक्रेता",
        "मैनुअल भर्ती (Reddit / मित्र)"
      ],
      rows: [
        [
          "लागत और डेवलपर समय",
          "$6–$20 वन-टाइम · ~15 मिनट सेटअप",
          "$0 नकद, पर रोज़ 20+ दूसरे ऐप्स खोलने में 12+ घंटे खर्च",
          "$5–$25 (अस्वीकृति और 14 दिन बर्बाद होने का उच्च जोखिम)",
          "$0 नकद, पर लोगों को याद दिलाने में कई दिन लगते हैं"
        ],
        [
          "बीच में 12 से कम टेस्टर्स होने का जोखिम",
          "कम (Standard/Premium में 15–25 टेस्टर्स + बफ़र दिन)",
          "बहुत अधिक (अपना ऐप पास होते ही लोग दूसरों के ऐप हटा देते हैं)",
          "उच्च (Google डुप्लिकेट या बॉट खातों को अमान्य कर देता है)",
          "मध्यम से उच्च (मित्र अक्सर वेब Opt-in लिंक भूल जाते हैं)"
        ],
        [
          "Play Console अकाउंट सुरक्षा",
          "पूरी तरह सुरक्षित — केवल `gootester-community@googlegroups.com` Google Group",
          "निजी फ़ोन में दर्जनों अनजान ऐप्स इंस्टॉल करने का जोखिम",
          "एडमिन एक्सेस मांगने पर Associated Account Ban का गंभीर खतरा",
          "सुरक्षित, लेकिन लॉन्च से पहले ऐप आइडिया सार्वजनिक हो जाता है"
        ],
        [
          "Production Access स्वीकृति की गारंटी",
          "ईमानदार नीति: अंतिम निर्णय केवल Google Play लेता है",
          "कोई गारंटी नहीं",
          "झूठे '100% गारंटीड अप्रूवल' दावे (खतरे का संकेत)",
          "कोई गारंटी नहीं"
        ]
      ]
    },
    faqsHeading: "Google Play Closed Testing (12 Testers / 14 Days) से जुड़े सामान्य प्रश्न",
    faqs: [
      {
        question: "क्या Google Play ने 20 टेस्टर्स की शर्त घटाकर 12 टेस्टर्स कर दी है?",
        answer:
          "हाँ। 13 नवंबर 2023 के बाद बने Personal डेवलपर खातों के लिए पहले 20 टेस्टर्स आवश्यक थे, जिसे अपडेट करके अब Closed Testing ट्रैक पर लगातार 14 दिनों तक कम से कम 12 Opted-in टेस्टर्स कर दिया गया है।"
      },
      {
        question: "क्या मुझे अपना Play Console पासवर्ड या Users and Permissions एक्सेस देना होगा?",
        answer:
          "बिल्कुल नहीं। किसी बाहरी व्यक्ति को Play Console में एडमिन अनुमति देने से Associated Account Ban का जोखिम रहता है। GOOtester में आप केवल `gootester-community@googlegroups.com` Google Group जोड़ते हैं।"
      },
      {
        question: "क्या GOOtester से Production Access अप्रूवल की 100% गारंटी मिलती है?",
        answer:
          "नहीं। ऐप की गुणवत्ता, नीति अनुपालन, टेस्टिंग गतिविधि और आपके प्रश्नावली उत्तरों की समीक्षा करके Production Access देने का एकमात्र अधिकार Google LLC के पास है। हम पारदर्शी प्रक्रिया और वास्तविक साक्ष्य प्रदान करते हैं।"
      },
      {
        question: "क्या असली फ़ोन पर होने वाला ऑटोमेटेड ADB QA 12 मानव टेस्टर्स में गिना जाता है?",
        answer:
          "कभी नहीं। Standard ($12) और Premium ($20) में वास्तविक ARM64 फ़ोन पर चलने वाला ADB QA (RAM PSS, `gfxinfo` फ़्रेम जैंक, क्रैश/ANR जांच) अलग पैनल में दर्ज होता है और मानव टेस्टर्स की संख्या में कभी नहीं जोड़ा जाता।"
      },
      {
        question: "यदि 'More testing required' के कारण Production Access रिजेक्ट हो जाए तो क्या करें?",
        answer:
          "अपना मौजूदा `applicationId` डिलीट न करें। Standard (15 टेस्टर्स, 16 दिन) या Premium (25 टेस्टर्स, 24 दिन) जैसे सुरक्षित मार्जिन के साथ Cycle 2 चलाएं, टेस्टर्स के फ़ीडबैक पर 2–3 नए `.aab` अपडेट्स रिलीज़ करें और पुनः आवेदन में प्रत्येक `versionCode` के सुधार स्पष्ट लिखें।"
      }
    ],
    disclaimer:
      "पारदर्शिता अस्वीकरण: GOOtester एक स्वतंत्र Android Closed Testing समन्वय और QA प्लेटफ़ॉर्म है तथा Google LLC से संबद्ध नहीं है। आधिकारिक दिन गणना और Production Access स्वीकृति का निर्णय केवल Google Play द्वारा लिया जाता है। हम नकली Play Store रिव्यू या स्टार रेटिंग कभी नहीं बेचते।"
  }
});

export const I18N_GUIDE_TOPICS = deepFreeze({
  "12-testers-14-days": {
    topicSlug: "12-testers-14-days",
    englishPath: "/blog/google-play-12-testers-14-days-complete-guide",
    englishTitle:
      "Google Play 12 Testers for 14 Days: The Complete 2026 Compliance Blueprint for Personal Developer Accounts",
    category: "Closed Testing Compliance"
  },
  "fix-item-not-found-404": {
    topicSlug: "fix-item-not-found-404",
    englishPath: "/errors/item-not-found-testing-url",
    englishTitle:
      "Fix Google Play Closed Testing 'Item Not Found' & Opt-In URL HTTP 404 Errors",
    category: "Play Console Diagnostics"
  },
  "production-access-rejected-fix": {
    topicSlug: "production-access-rejected-fix",
    englishPath: "/errors/production-access-more-testing-required",
    englishTitle:
      "Fix 'Apply for Production Access: More Testing Required' Rejection in Play Console",
    category: "Production Access Recovery"
  },
  "developer-verification-2027": WAVE7_NEW_GUIDE_TOPIC_META
});

export const I18N_PILLAR_GUIDES = deepFreeze([
  // =========================================================================
  // 1. VIETNAMESE (vi — Tiếng Việt)
  // =========================================================================
  {
    langCode: "vi",
    nativeLangName: "Tiếng Việt",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/vi/guides/12-testers-14-days",
    title: "Hướng dẫn toàn diện Google Play 12 Tester trong 14 Ngày (Cập nhật 2026)",
    subtitle:
      "Quy trình kỹ thuật thiết lập kênh Thử nghiệm khép kín, duy trì 12+ người thử nghiệm opt-in liên tục 14 ngày, cập nhật AAB theo phản hồi thực tế và chuẩn bị hồ sơ Quyền truy cập sản xuất.",
    metaTitle: "Hướng dẫn Google Play 12 Tester 14 Ngày Toàn Diện 2026 — GOOtester",
    metaDescription:
      "Hướng dẫn chi tiết quy tắc 12 tester trong 14 ngày liên tục trên Google Play Console: cấu hình Google Groups, giữ chuỗi opt-in, cập nhật AAB và xin Production.",
    directAnswer:
      "Mọi tài khoản nhà phát triển cá nhân trên Google Play tạo sau ngày 13/11/2023 phải vận hành kênh Thử nghiệm khép kín với tối thiểu 12 người dùng thực opt-in liên tục suốt 14 ngày cho từng ứng dụng trước khi mở khóa nút đăng ký Quyền truy cập sản xuất.",
    ctaPrimaryLabel: "Bắt đầu chiến dịch 14 ngày ($6–$20)",
    backToHubLabel: "Quay lại trang Tiếng Việt (/vi)",
    sections: [
      {
        heading: "1. Cơ chế tính 14 ngày liên tục của Google Play Console",
        paragraphs: [
          "Google Play Console đánh giá tiến độ thử nghiệm khép kín theo từng mốc 24 giờ cho riêng từng mã gói (`applicationId`). Đồng hồ chính thức của Google không chạy ngay khi bạn tải tệp `.aab` lên hoặc nhấn lưu danh sách email, mà chỉ bắt đầu tính khi bản phát hành vượt qua bước xét duyệt chính sách ban đầu và có ít nhất 12 tài khoản Google độc lập chấp nhận lời mời trên trang Web Opt-in.",
          "Yếu tố quan trọng nhất là tính liên tục không gián đoạn: nếu vào ngày thứ 10 có 1 người rời nhóm hoặc hủy opt-in khiến tổng số người tham gia tụt từ 12 xuống 11, chuỗi ngày hợp lệ có nguy cơ bị đứt gãy. Vì vậy, việc bố trí biên độ an toàn 15 tester trong 16 ngày ($12 Standard) hoặc 25 tester trong 24 ngày ($20 Premium) giúp bảo vệ tiến độ phát hành tốt hơn nhiều so với con số 12 sát nút."
        ],
        bullets: [
          "Kênh Thử nghiệm nội bộ (Internal Testing) và Thử nghiệm mở (Open Testing) không được tính vào điều kiện 12 tester / 14 ngày.",
          "Mỗi ứng dụng mới (`applicationId`) trên tài khoản cá nhân đều phải hoàn thành chu kỳ 14 ngày riêng biệt.",
          "Đồng hồ dịch vụ GOOtester chỉ bắt đầu chạy sau khi cấu hình Google Group `gootester-community@googlegroups.com` được xác minh sẵn sàng."
        ]
      },
      {
        heading: "2. Cấu hình Google Groups an toàn không cần chia sẻ quyền quản trị",
        paragraphs: [
          "Sai lầm bảo mật nghiêm trọng nhất của lập trình viên độc lập là cấp quyền quản trị trong mục Người dùng và quyền (Users and permissions) cho bên thứ ba không rõ danh tính, dẫn tới nguy cơ khóa tài khoản liên đới (Associated Account Ban). Mô hình chuẩn kỹ thuật là ủy quyền danh sách người thử nghiệm thông qua một địa chỉ Google Groups duy nhất ngay trên kênh Thử nghiệm khép kín.",
          "Khi thêm `gootester-community@googlegroups.com` vào tab Người thử nghiệm (Testers), mở toàn bộ Quốc gia/khu vực (Countries/regions) và gửi xét duyệt trong Tổng quan về hoạt động xuất bản (Publishing overview), bạn giữ nguyên 100% quyền kiểm soát khóa ký `.jks` lẫn tài khoản Play Console của mình. Mọi dữ liệu chẩn đoán ADB QA trên thiết bị ARM64 vật lý (RAM PSS, độ giật khung hình `gfxinfo`, kiểm tra crash/ANR) luôn được ghi nhận ở bảng riêng và không bao giờ gộp vào số lượng tester con người."
        ],
        bullets: [
          "Chọn đúng tùy chọn Google Groups trong tab Testers và nhập chính xác `gootester-community@googlegroups.com`.",
          "Kích hoạt đầy đủ danh sách quốc gia trên chính kênh Closed Testing để tránh lỗi chặn vùng địa lý.",
          "Kiểm tra mục Publishing overview và nhấn Gửi đi xét duyệt (Send for review) cho mọi thay đổi đang chờ."
        ]
      },
      {
        heading: "3. Xây dựng lịch sử cập nhật AAB và hồ sơ Quyền truy cập sản xuất",
        paragraphs: [
          "Đạt đủ 14 ngày mới chỉ mở khóa biểu mẫu đăng ký; đội ngũ xét duyệt của Google Play vẫn kiểm tra chất lượng thực thi thử nghiệm trước khi cấp Quyền truy cập sản xuất (Production Access). Một kênh giữ nguyên `versionCode 1` suốt hai tuần mà không có bất kỳ bản vá lỗi hay ghi chú phát hành nào thường bị đánh giá là thử nghiệm hình thức.",
          "Trong suốt chiến dịch, hãy thu thập góp ý giao diện và luồng nghiệp vụ từ người thử nghiệm thực, phát hành 2 đến 3 bản cập nhật `.aab` tăng `versionCode` (ví dụ `v1.0.0 → v1.0.1 → v1.0.2`), đồng thời giữ tỷ lệ crash/ANR trong Android Vitals ở mức 0. Lưu ý rằng chỉ Google Play mới có thẩm quyền phê duyệt Production Access; không một dịch vụ trung thực nào được phép cam kết đậu 100% hoặc bán đánh giá ảo."
        ],
        bullets: [
          "Phát hành ít nhất 2 bản cập nhật `.aab` sửa lỗi thực tế vào khoảng ngày 5 và ngày 10 của chu kỳ.",
          "Cung cấp tài khoản đăng nhập mẫu hợp lệ trong mục Quyền truy cập ứng dụng (App access) nếu ứng dụng có màn hình đăng nhập.",
          "Trích dẫn cụ thể số `versionCode` và các lỗi đã khắc phục khi trả lời 3 câu hỏi xét duyệt Production Access."
        ]
      }
    ],
    checklist: [
      "Bản phát hành `.aab` trên kênh Closed Testing đã hiển thị trạng thái xanh 'Khả dụng cho người thử nghiệm đã chọn'.",
      "Đã chọn Google Groups với địa chỉ `gootester-community@googlegroups.com` và mở toàn bộ Quốc gia/khu vực cho kênh thử nghiệm.",
      "Không còn thay đổi nào bị treo trong mục Tổng quan về hoạt động xuất bản (Publishing overview).",
      "Đã lên lịch phát hành 2–3 bản cập nhật `versionCode` và kiểm tra Android Vitals không có lỗi crash/ANR."
    ],
    faqs: [
      {
        question: "GOOtester có cam kết đảm bảo 100% được duyệt Production Access không?",
        answer:
          "Không. Chỉ riêng Google Play mới có quyền đánh giá ứng dụng và quyết định cấp hay từ chối Quyền truy cập sản xuất. GOOtester điều phối người thử nghiệm thực, tách bạch dữ liệu ADB QA và hỗ trợ bạn chuẩn bị bằng chứng kỹ thuật minh bạch."
      },
      {
        question: "Các lượt kiểm thử tự động ADB QA trên điện thoại thật có tính vào 12 người thử nghiệm không?",
        answer:
          "Tuyệt đối không. Mọi phép đo ADB QA trên thiết bị ARM64 vật lý trong gói Standard ($12) và Premium ($20) được báo cáo ở phân khu Automated QA độc lập, hoàn toàn tách biệt với 12–25 tester con người."
      },
      {
        question: "Khi nào thời gian 14 ngày dịch vụ của GOOtester bắt đầu tính?",
        answer:
          "Đồng hồ dịch vụ không bao giờ chạy ngay lúc thanh toán, mà chỉ kích hoạt sau khi cấu hình Google Group `gootester-community@googlegroups.com` trên kênh Closed Testing của bạn được xác minh hoạt động."
      }
    ]
  },
  {
    langCode: "vi",
    nativeLangName: "Tiếng Việt",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/vi/guides/fix-item-not-found-404",
    title: "Cách sửa lỗi HTTP 404 & 'Không tìm thấy mục' trên liên kết Closed Testing Google Play",
    subtitle:
      "Chẩn đoán nhanh nguyên nhân URL `play.google.com/apps/testing/<package>` trả về lỗi 404 trên trình duyệt hoặc cửa hàng Google Play báo 'Item not found' sau khi nhấn tham gia.",
    metaTitle: "Sửa lỗi 404 & Không tìm thấy mục Closed Testing Google Play — GOOtester",
    metaDescription:
      "Khắc phục triệt để lỗi HTTP 404 và 'Không tìm thấy mục' (Item not found) khi mở link opt-in thử nghiệm khép kín Google Play: Publishing Overview, vùng quốc gia.",
    directAnswer:
      "Lỗi HTTP 404 hoặc 'Không tìm thấy mục' trên liên kết thử nghiệm khép kín Google Play xuất phát từ 4 nguyên nhân chính: mở link ở tab ẩn danh chưa đăng nhập, thay đổi còn kẹt trong Publishing Overview, chưa bật đủ Quốc gia/khu vực trên kênh thử nghiệm, hoặc bản AAB đầu tiên vẫn đang chờ duyệt.",
    ctaPrimaryLabel: "Xác minh kênh & bắt đầu 14 ngày ($6–$20)",
    backToHubLabel: "Quay lại trang Tiếng Việt (/vi)",
    sections: [
      {
        heading: "1. Vì sao Google Play cố ý trả về HTTP 404 cho truy cập chưa xác thực",
        paragraphs: [
          "Rất nhiều nhà phát triển hoảng hốt khi sao chép đường dẫn Web Opt-in (`https://play.google.com/apps/testing/com.example.app`) từ Play Console, dán vào cửa sổ ẩn danh để kiểm tra và nhận ngay màn hình trắng báo lỗi máy chủ HTTP 404. Trên thực tế, Google chủ động trả về mã 404 thay vì 403 đối với mọi trình duyệt chưa đăng nhập hoặc tài khoản nằm ngoài Google Group nhằm ngăn chặn việc dò quét tên gói ứng dụng chưa phát hành.",
          "Do đặc tính bảo mật này, các công cụ kiểm tra HTTP công khai không đăng nhập luôn nhận kết quả 404. Tuy nhiên, nếu một người thử nghiệm đã đăng nhập đúng tài khoản thuộc nhóm `gootester-community@googlegroups.com` mà vẫn gặp lỗi 404 trên trang web, nghĩa là cấu hình kênh trong Play Console của bạn chưa được xuất bản hoàn tất ra hệ thống phân phối."
        ],
        bullets: [
          "Không bao giờ dùng cửa sổ ẩn danh (Incognito) hoặc lệnh `curl` không phiên đăng nhập để kết luận link opt-in bị hỏng.",
          "Đảm bảo bạn sao chép đúng URL `https://play.google.com/apps/testing/<package>`, không phải đường dẫn quản trị nội bộ Play Console.",
          "Xác nhận tài khoản Google trên trình duyệt web và tài khoản đang mở trong ứng dụng CH Play trên điện thoại là cùng một email."
        ]
      },
      {
        heading: "2. Xử lý thay đổi bị treo trong Publishing Overview và chế độ Xuất bản có quản lý",
        paragraphs: [
          "Trong hơn 70% trường hợp hỗ trợ kỹ thuật, nhà phát triển đã điền `gootester-community@googlegroups.com` vào tab Người thử nghiệm và nhấn Lưu (Save), nhưng quên mở mục Tổng quan về hoạt động xuất bản (Publishing overview) ở thanh menu bên trái để nhấn nút Gửi các thay đổi đi xét duyệt (Send changes for review). Khi thay đổi vẫn nằm ở trạng thái bản nháp chờ gửi, máy chủ Google Play chưa kích hoạt quyền truy cập cho nhóm mới.",
          "Ngoài ra, nếu bạn bật tính năng Xuất bản có quản lý (Managed publishing), ngay cả khi Google đã duyệt xong bản `.aab` và danh sách Google Group, các thay đổi đó vẫn bị giữ lại trong hàng đợi cho đến khi bạn tự tay nhấn Xuất bản thay đổi (Publish changes). Hãy tắt Managed publishing cho giai đoạn thử nghiệm khép kín hoặc giải phóng hàng đợi ngay lập tức."
        ],
        bullets: [
          "Mở Play Console -> Tổng quan về hoạt động xuất bản và gửi toàn bộ mục đang chờ xét duyệt.",
          "Kiểm tra xem tính năng Xuất bản có quản lý (Managed publishing) có đang chặn phát hành tự động hay không.",
          "Xác nhận trạng thái bản phát hành `.aab` đầu tiên đã chuyển từ 'Đang xét duyệt' sang 'Khả dụng cho người thử nghiệm đã chọn'."
        ]
      },
      {
        heading: "3. Khắc phục lỗi 'Không tìm thấy mục' trên CH Play do giới hạn Quốc gia hoặc ứng dụng trả phí",
        paragraphs: [
          "Nếu người thử nghiệm mở được trang Web Opt-in, nhấn nút 'Trở thành người thử nghiệm' thành công nhưng khi chuyển sang ứng dụng Google Play Store trên điện thoại lại thấy thông báo 'Không tìm thấy mục' (Item not found), thủ phạm gần như chắc chắn là danh sách Quốc gia/khu vực của kênh Thử nghiệm khép kín. Kênh Closed Testing quản lý bảng quốc gia độc lập, không tự động kế thừa thiết lập quốc gia bạn thêm sau này ở kênh Sản xuất.",
          "Hãy vào đúng kênh Thử nghiệm khép kín -> Quản lý kênh -> Quốc gia/khu vực (Countries/regions), thêm toàn bộ hơn 170 quốc gia rồi lưu và gửi duyệt lại. Đồng thời, nếu ứng dụng của bạn đặt giá bán khác 0đ, người thử nghiệm vẫn phải thanh toán trừ khi bạn tạm chuyển ứng dụng sang miễn phí trong giai đoạn thử nghiệm hoặc tạo chương trình khuyến mãi."
        ],
        bullets: [
          "Bật tất cả 170+ Quốc gia/khu vực trực tiếp bên trong kênh Closed Testing đang chạy.",
          "Trên điện thoại Android bị kẹt bộ nhớ đệm, xóa cache ứng dụng Google Play Store (`com.android.vending`) rồi mở lại link sau khi opt-in.",
          "Chỉ kích hoạt đồng hồ dịch vụ GOOtester sau khi liên kết opt-in và nhóm `gootester-community@googlegroups.com` đã thông suốt."
        ]
      }
    ],
    checklist: [
      "Nút radio 'Google Groups' được chọn trong tab Testers và chứa chính xác `gootester-community@googlegroups.com`.",
      "Tab Quốc gia/khu vực (Countries/regions) của kênh Closed Testing đã bật toàn bộ quốc gia.",
      "Mục Tổng quan về hoạt động xuất bản không còn thay đổi chờ gửi duyệt hay bị giữ bởi Managed publishing.",
      "Người thử nghiệm đăng nhập cùng một tài khoản Google trên cả trình duyệt opt-in lẫn ứng dụng CH Play."
    ],
    faqs: [
      {
        question: "Mất bao lâu để Google Play duyệt bản phát hành Closed Testing đầu tiên và mở link opt-in?",
        answer:
          "Đối với ứng dụng mới trên tài khoản cá nhân, lần xét duyệt chính sách đầu tiên của Google Play thường mất từ 24 giờ đến 5 ngày làm việc. Link Web Opt-in chỉ hoạt động cho nhóm tester sau khi trạng thái kênh chuyển sang khả dụng."
      },
      {
        question: "Tại sao thêm quốc gia ở kênh Production rồi mà tester ở nước ngoài vẫn gặp 'Item not found'?",
        answer:
          "Mỗi kênh thử nghiệm khép kín có cấu hình Quốc gia/khu vực riêng biệt. Bạn bắt buộc phải thêm đầy đủ quốc gia ngay bên trong mục Quản lý kênh của Closed Testing và lưu thay đổi."
      },
      {
        question: "Tôi có bị mất ngày dịch vụ GOOtester trong lúc chờ sửa lỗi 404 không?",
        answer:
          "Không. Bộ đếm ngày dịch vụ của GOOtester chỉ bắt đầu chạy sau khi cấu hình kênh và nhóm `gootester-community@googlegroups.com` của bạn được xác nhận hoạt động hợp lệ."
      }
    ]
  },
  {
    langCode: "vi",
    nativeLangName: "Tiếng Việt",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/vi/guides/production-access-rejected-fix",
    title: "Cách khắc phục lỗi từ chối Quyền truy cập sản xuất 'Cần thử nghiệm thêm' (More testing required)",
    subtitle:
      "Kế hoạch phục hồi Chu kỳ 2 bài bản khi Google Play từ chối đơn xin Production Access đầu tiên mà không cần xóa ứng dụng hay đổi tên gói `applicationId`.",
    metaTitle: "Khắc phục từ chối Production Access: Cần thử nghiệm thêm — GOOtester",
    metaDescription:
      "Cách khắc phục khi Google Play từ chối Quyền truy cập sản xuất (More testing required): giữ package ID, tăng biên độ tester và cập nhật AAB thực tế.",
    directAnswer:
      "Khi bị từ chối Quyền truy cập sản xuất do 'Cần thử nghiệm thêm', đừng xóa ứng dụng hay đổi `applicationId`. Hãy chạy Chu kỳ 2 với 15–25 người thử nghiệm thực trong 16–24 ngày, tung 2–3 bản vá `.aab` và nêu rõ từng `versionCode`.",
    ctaPrimaryLabel: "Khởi chạy gói phục hồi Chu kỳ 2 ($12–$20)",
    backToHubLabel: "Quay lại trang Tiếng Việt (/vi)",
    sections: [
      {
        heading: "1. Giải mã lý do thực sự đằng sau thông báo 'More testing required'",
        paragraphs: [
          "Nhận email từ chối `Apply for production access: More testing required` sau 2 tuần chờ đợi là cú sốc lớn nhất với nhà phát triển độc lập, nhất là khi Google cố tình không tiết lộ công thức chấm điểm chi tiết để chống gian lận. Khi bị từ chối, Play Console yêu cầu thực hiện thêm một chu kỳ thử nghiệm khép kín liên tục (thường 14 ngày nữa) trước khi mở lại nút nộp đơn.",
          "Qua đối chiếu thực tế, có 4 tín hiệu kỹ thuật thường dẫn tới kết quả này: giữ nguyên duy nhất một bản build từ ngày 1 đến ngày 14 mà không có cập nhật sửa lỗi; nhóm người thử nghiệm chéo (test-for-test) gỡ cài đặt sớm làm hụt mốc 12 người hoặc chỉ mở ứng dụng vài giây; còn lỗi crash/ANR trong Báo cáo trước khi ra mắt (Pre-launch report); hoặc trả lời 3 câu hỏi xét duyệt bằng văn mẫu chung chung không có dẫn chứng kỹ thuật."
        ],
        bullets: [
          "Kiểm tra ngay tab Android Vitals và Báo cáo trước khi ra mắt để xử lý triệt để mọi lỗi crash hoặc tràn giao diện.",
          "Rà soát lại lịch sử số lượng người thử nghiệm opt-in trên biểu đồ Play Console xem có ngày nào chạm đáy dưới 12 không.",
          "Kiểm tra lại thông tin đăng nhập thử nghiệm trong mục Quyền truy cập ứng dụng (App access) còn hoạt động hay đã hết hạn."
        ]
      },
      {
        heading: "2. Tại sao xóa ứng dụng tạo `applicationId` mới lại phản tác dụng",
        paragraphs: [
          "Trên nhiều diễn đàn xuất hiện lời khuyên sai lầm rằng khi bị từ chối, bạn nên bỏ gói `com.example.app` cũ để tạo ứng dụng mới `com.example.app2`. Cách làm này vừa khiến bạn mất thêm nhiều ngày xét duyệt từ đầu, làm hỏng toàn bộ cấu hình SHA-1 của Firebase Auth, OAuth, thanh toán nội bộ, vừa tạo dấu hiệu tải lại nhị phân trùng lặp đáng ngờ trên cùng tài khoản cá nhân.",
          "Ngược lại, tiếp tục Chu kỳ 2 ngay trên `applicationId` hiện tại mang lại lợi thế lớn: chuỗi `versionCode` nối tiếp từ Chu kỳ 1 sang Chu kỳ 2 (`versionCode 1` tới `versionCode 6`) tạo thành bằng chứng kỹ thuật thuyết phục cho người xét duyệt thấy rằng bạn thực sự lắng nghe phản hồi và hoàn thiện sản phẩm nghiêm túc."
        ],
        bullets: [
          "Giữ nguyên `applicationId` và kênh Closed Testing hiện có để bảo toàn lịch sử phiên bản.",
          "Bổ sung nút 'Gửi góp ý / Báo lỗi' gọn nhẹ ngay trong phần Cài đặt của ứng dụng trước khi bước vào Chu kỳ 2.",
          "Nâng biên độ lên 15 tester / 16 ngày ($12 Standard) hoặc 25 tester / 24 ngày ($20 Premium) để loại bỏ rủi ro rớt số lượng."
        ]
      },
      {
        heading: "3. Lộ trình cập nhật `.aab` và cách viết lại 3 câu trả lời thuyết phục",
        paragraphs: [
          "Trước Ngày 1 của Chu kỳ 2, hãy chạy kiểm tra ổn định trên thiết bị ARM64 vật lý (trong GOOtester Standard & Premium, dữ liệu ADB QA như RAM PSS và độ trễ khung hình `gfxinfo` được tách riêng minh bạch, không bao giờ tính vào quân số tester con người). Sau đó, trong quá trình 14–21 ngày thử nghiệm, hãy tung ra ít nhất 2–3 bản cập nhật `.aab` giải quyết các vấn đề cụ thể do người thử nghiệm ghi nhận.",
          "Khi biểu mẫu đăng ký mở lại, hãy bỏ hoàn toàn các câu trả lời sáo rỗng kiểu 'Bạn bè tôi đã test và không có lỗi'. Thay vào đó, hãy nêu rõ ở từng câu hỏi: phương thức thu thập phản hồi qua kênh thử nghiệm khép kín, danh sách từng `versionCode` kèm lỗi UI/logic đã sửa (ví dụ tối ưu tràn thanh điều hướng Android 15 ở `versionCode 4`, xử lý ngoại lệ mạng ngoại tuyến ở `versionCode 5`), và chỉ số 0% crash/ANR trên Android Vitals. Xin lưu ý chỉ Google Play mới quyết định phê duyệt cuối cùng."
        ],
        bullets: [
          "Ghi chú phát hành (Release notes) rõ ràng, cụ thể cho từng bản `.aab` tải lên trong Chu kỳ 2.",
          "Đối chiếu chính xác tên phiên bản, `versionCode` và hạng mục sửa lỗi trong câu hỏi số 2 của đơn Production Access.",
          "Tránh xa mọi dịch vụ hứa hẹn 'cam kết đậu 100%' hoặc yêu cầu cấp quyền Admin vào Play Console của bạn."
        ]
      }
    ],
    checklist: [
      "Giữ nguyên `applicationId` hiện tại, không tạo ứng dụng trùng lặp để lách đợt xét duyệt.",
      "Khắc phục 100% cảnh báo crash, ANR và lỗi bố cục trong Báo cáo trước khi ra mắt (Pre-launch report).",
      "Duy trì biên độ 15–25 người thử nghiệm thực trong 16–24 ngày kèm 2–3 bản cập nhật `.aab` thực chất.",
      "Soạn câu trả lời cho 3 câu hỏi Production Access dựa trên nhật ký `versionCode` và số liệu ổn định thực tế."
    ],
    faqs: [
      {
        question: "Bị từ chối Quyền truy cập sản xuất 1 lần có làm tài khoản Play Console bị phạt không?",
        answer:
          "Không. 'Cần thử nghiệm thêm' là yêu cầu bổ sung chất lượng thử nghiệm chứ không phải gậy vi phạm chính sách (Policy strike), miễn là ứng dụng của bạn không vi phạm nội dung hay bảo mật."
      },
      {
        question: "Trong Chu kỳ 2 tôi có cần thay mới hoàn toàn danh sách người thử nghiệm không?",
        answer:
          "Không bắt buộc xóa nhóm cũ, nhưng việc mở rộng quy mô lên 15–25 người thử nghiệm thực thông qua `gootester-community@googlegroups.com` và phát hành bản cập nhật mới giúp cải thiện rõ rệt độ sâu tương tác."
      },
      {
        question: "Gói Premium ($20) của GOOtester có đảm bảo chắc chắn vượt qua Chu kỳ 2 không?",
        answer:
          "Không bên nào có thể cam kết kết quả vì Google Play là đơn vị duy nhất xét duyệt. Gói Premium ($20) cung cấp 25 tester thực trong 24 ngày (gồm 3 ngày đệm), theo dõi chuỗi phản hồi đa phiên bản và báo cáo ADB QA tách biệt để hồ sơ của bạn vững chắc nhất."
      }
    ]
  },

  // =========================================================================
  // 2. PORTUGUESE (pt — Português)
  // =========================================================================
  {
    langCode: "pt",
    nativeLangName: "Português",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/pt/guides/12-testers-14-days",
    title: "Guia Completo: 12 Testadores por 14 Dias no Google Play Console (2026)",
    subtitle:
      "Arquitetura prática para configurar a faixa de Teste Fechado, manter a continuidade ininterrupta de 12+ testadores humanos, publicar correções AAB e solicitar o Acesso à Produção.",
    metaTitle: "Guia 12 Testadores por 14 Dias no Google Play (2026) — GOOtester",
    metaDescription:
      "Domine a regra de 12 testadores por 14 dias consecutivos no Google Play Console: configuração via Google Groups, atualizações AAB e pedido de Produção.",
    directAnswer:
      "Toda conta pessoal de desenvolvedor Google Play criada após 13 de novembro de 2023 precisa manter pelo menos 12 testadores humanos ativos com opt-in contínuo durante 14 dias consecutivos em uma faixa de Teste Fechado para cada aplicativo antes de liberar o pedido de Acesso à Produção.",
    ctaPrimaryLabel: "Iniciar campanha de 14 dias ($6–$20)",
    backToHubLabel: "Voltar para a página em Português (/pt)",
    sections: [
      {
        heading: "1. Como funciona o contador de 14 dias consecutivos no Play Console",
        paragraphs: [
          "O Google Play Console audita o cumprimento da regra por pacote (`applicationId`) em janelas diárias consecutivas. O cronômetro oficial não começa no momento em que você envia o arquivo `.aab` nem quando salva a lista de testadores; ele só avança depois que a versão inicial do Teste Fechado é aprovada pela revisão do Google e ao menos 12 contas Google distintas aceitam o convite no link Web de opt-in.",
          "Como a contagem exige continuidade ininterrupta, operar exatamente no limite mínimo de 12 pessoas cria fragilidade operacional: basta um voluntário sair do grupo ou revogar o opt-in no 11º dia para interromper a sequência. Trabalhar com folga de 15 testadores por 16 dias ($12 Standard) ou 25 testadores por 24 dias ($20 Premium) absorve oscilações naturais sem comprometer o cronograma."
        ],
        bullets: [
          "Faixas de Teste Interno (Internal Testing) e Teste Aberto não contam para desbloquear o Acesso à Produção.",
          "Cada novo `applicationId` publicado em conta pessoal exige seu próprio ciclo completo de 14 dias.",
          "O relógio de serviço da GOOtester só inicia após a verificação técnica do Google Group `gootester-community@googlegroups.com`."
        ]
      },
      {
        heading: "2. Delegação segura por Google Groups sem expor credenciais",
        paragraphs: [
          "Nunca compartilhe sua senha nem convide terceiros desconhecidos na aba Usuários e permissões do Play Console — essa prática expõe sua conta ao risco severo de banimento por associação (Associated Account Ban). O método nativo e seguro recomendado pela engenharia Android é vincular um único Google Group diretamente à aba Testadores da faixa de Teste Fechado.",
          "Ao selecionar Google Groups, informar `gootester-community@googlegroups.com`, liberar todos os países/regiões na própria faixa fechada e enviar as alterações na Visão geral da publicação, sua chave de assinatura e seu painel permanecem 100% isolados. Além disso, nos planos Standard e Premium, a telemetria automatizada via ADB em aparelhos ARM64 físicos (RAM PSS, engasgos de quadros `gfxinfo` e checagem de crash/ANR) é registrada separadamente e jamais somada aos testadores humanos."
        ],
        bullets: [
          "Ative a opção Google Groups na faixa de Teste Fechado e insira `gootester-community@googlegroups.com` sem espaços extras.",
          "Habilite todos os 170+ países e regiões na aba Países/regiões do próprio canal de Teste Fechado.",
          "Verifique a Visão geral da publicação (Publishing overview) para garantir que não haja revisões retidas."
        ]
      },
      {
        heading: "3. Iteração de pacotes `.aab` e preparação para o Acesso à Produção",
        paragraphs: [
          "Cumprir os 14 dias apenas habilita o botão de candidatura; a decisão de aprovar ou recusar o Acesso à Produção cabe exclusivamente ao Google Play. Revisores analisam se o período fechado gerou melhorias reais de engenharia ou se o `versionCode 1` ficou estático do primeiro ao último dia sem notas de versão nem correções.",
          "Durante a janela de testes, publique de 2 a 3 atualizações incrementais do seu Android App Bundle (`v1.0.0 → v1.0.1 → v1.0.2`) corrigindo ajustes de layout, fluxos de autenticação e compatibilidade com Android 15/16 apontados pelos participantes, mantendo zero falhas críticas no Android Vitals para sustentar respostas técnicas sólidas no questionário final."
        ],
        bullets: [
          "Envie 2–3 builds `.aab` incrementais com notas de lançamento claras ao longo das duas semanas.",
          "Cadastre credenciais de demonstração válidas em Acesso ao app caso o aplicativo exija login.",
          "Cite números exatos de `versionCode` e bugs corrigidos nas três perguntas obrigatórias do formulário."
        ]
      }
    ],
    checklist: [
      "O pacote `.aab` na faixa de Teste Fechado exibe o status ativo 'Disponível para testadores selecionados'.",
      "O grupo `gootester-community@googlegroups.com` está salvo em Google Groups e todos os países estão liberados na faixa.",
      "Nenhuma alteração pendente está travada na Visão geral da publicação ou na Publicação gerenciada.",
      "Há um plano de 2–3 atualizações `versionCode` e monitoramento ativo de crashes/ANRs no Android Vitals."
    ],
    faqs: [
      {
        question: "A GOOtester garante aprovação automática do Acesso à Produção no Google Play?",
        answer:
          "Não. Somente o Google Play avalia seu aplicativo e decide sobre o Acesso à Produção. Fornecemos coordenação real de testadores humanos, diagnósticos ADB separados e documentação técnica transparente, sem promessas enganosas nem avaliações falsas."
      },
      {
        question: "Os testes automatizados de ADB QA em celulares físicos contam dentro dos 12 testadores?",
        answer:
          "Jamais. Os diagnósticos automatizados via ADB em dispositivos ARM64 reais (planos Standard de $12 e Premium de $20) ficam estritamente isolados em um painel próprio de QA e nunca entram na meta de 12 a 25 testadores humanos."
      },
      {
        question: "Quando começa a contar o prazo do meu pacote na GOOtester?",
        answer:
          "Nunca no momento do pagamento. O relógio de serviço só é acionado depois que a configuração do Google Group `gootester-community@googlegroups.com` e o link de opt-in são verificados como ativos."
        }
    ]
  },
  {
    langCode: "pt",
    nativeLangName: "Português",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/pt/guides/fix-item-not-found-404",
    title: "Como Corrigir o Erro HTTP 404 e 'Item não encontrado' no Link de Teste Fechado do Google Play",
    subtitle:
      "Passo a passo técnico para resolver links `play.google.com/apps/testing/<pacote>` que retornam 404 na web ou exibem 'Item não encontrado' na Play Store do celular.",
    metaTitle: "Corrigir Erro 404 e Item Não Encontrado no Teste Fechado — GOOtester",
    metaDescription:
      "Resolva o erro HTTP 404 na URL de opt-in e 'Item não encontrado' no Teste Fechado do Google Play: Visão geral da publicação, países e Google Groups.",
    directAnswer:
      "O erro HTTP 404 ou 'Item não encontrado' no link de Teste Fechado do Google Play ocorre por quatro motivos principais: abertura em aba anônima sem login autorizado, alterações pendentes na Visão geral da publicação, países não habilitados na faixa fechada ou primeira revisão ainda em andamento.",
    ctaPrimaryLabel: "Validar faixa e iniciar 14 dias ($6–$20)",
    backToHubLabel: "Voltar para a página em Português (/pt)",
    sections: [
      {
        heading: "1. Por que o Google Play retorna HTTP 404 propositalmente em abas anônimas",
        paragraphs: [
          "É muito comum o desenvolvedor copiar a URL de participação na Web (`https://play.google.com/apps/testing/com.example.app`), testar em uma janela anônima do navegador e se deparar com uma página de erro HTTP 404 informando que o endereço não foi encontrado no servidor. Esse comportamento é intencional: o Google Play oculta pacotes não publicados sob HTTP 404 para qualquer sessão sem cookie autenticado pertencente ao grupo autorizado, evitando enumeração pública de aplicativos privados.",
          "Portanto, testes anônimos ou verificadores HTTP sem autenticação sempre receberão 404. O problema real existe apenas quando uma conta Google devidamente incluída no grupo `gootester-community@googlegroups.com` continua recebendo 404 na tela de opt-in ou vê 'Item não encontrado' ao abrir a Google Play Store no Android."
        ],
        bullets: [
          "Nunca valide o link de Teste Fechado usando modo anônimo (Incognito) ou sessões desconectadas.",
          "Confirme que copiou o link público `play.google.com/apps/testing/<pacote>` e não a URL interna do painel Play Console.",
          "Garanta que o aparelho Android esteja logado na Play Store exatamente com o mesmo e-mail usado no opt-in web."
        ]
      },
      {
        heading: "2. Liberando lotes retidos na Visão Geral da Publicação e Publicação Gerenciada",
        paragraphs: [
          "Mais de dois terços dos chamados de URL 404 acontecem porque o desenvolvedor adicionou `gootester-community@googlegroups.com` na aba Testadores, clicou em Salvar, mas não acessou o menu lateral Visão geral da publicação (Publishing overview) para clicar em Enviar alterações para avaliação (Send changes for review). Enquanto esse lote permanecer em rascunho local, o vínculo do Google Group não é propagado para os servidores da loja.",
          "Outro bloqueio frequente é a Publicação gerenciada (Managed publishing): quando ativada, mesmo após a aprovação do Google, a versão `.aab` e a lista de testadores ficam represadas aguardando um clique manual em Publicar alterações. Desative a Publicação gerenciada durante o Teste Fechado ou publique imediatamente os itens aprovados."
        ],
        bullets: [
          "Abra Visão geral da publicação no menu esquerdo e envie todas as alterações pendentes para revisão.",
          "Desative a Publicação gerenciada ou libere manualmente as mudanças já aprovadas na fila.",
          "Aguarde o status da faixa mudar de 'Em análise' para 'Disponível para testadores selecionados'."
        ]
      },
      {
        heading: "3. Resolvendo 'Item não encontrado' na Play Store por bloqueio de Países/Regiões",
        paragraphs: [
          "Quando o testador consegue clicar em 'Tornar-se um testador' no navegador, mas o aplicativo da Google Play Store no smartphone exibe 'Item não encontrado', a causa clássica é disponibilidade geográfica. Cada faixa de Teste Fechado mantém sua própria matriz de Países/regiões independente da faixa de Produção.",
          "Se você habilitou apenas o Brasil ou Portugal na criação da faixa, testadores com conta da Play Store vinculada a outras regiões ficarão bloqueados no download. Acesse Teste Fechado -> Gerenciar faixa -> Países/regiões, adicione todos os países disponíveis, salve e envie a atualização na Visão geral da publicação."
        ],
        bullets: [
          "Habilite todos os 170+ países diretamente dentro da faixa ativa de Teste Fechado.",
          "Caso o erro persista logo após o opt-in, limpe o cache do app Google Play Store (`com.android.vending`) no celular.",
          "Se o app for pago, configure-o temporariamente como gratuito durante o ciclo fechado para evitar barreiras de cobrança regional."
        ]
      }
    ],
    checklist: [
      "A opção 'Google Groups' está marcada na aba Testadores com o endereço exato `gootester-community@googlegroups.com`.",
      "Todos os países e regiões foram adicionados na própria faixa de Teste Fechado.",
      "A Visão geral da publicação não possui alterações aguardando envio ou publicação manual.",
      "O lançamento `.aab` está 100% distribuído e com status 'Disponível para testadores selecionados'."
    ],
    faqs: [
      {
        question: "Quanto tempo leva a primeira revisão de uma faixa de Teste Fechado no Google Play?",
        answer:
          "Em contas pessoais novas, a primeira revisão de políticas do `.aab` inicial costuma levar entre 24 horas e 5 dias úteis. O link de opt-in só passa a funcionar após essa aprovação."
      },
      {
        question: "Já liberei todos os países na Produção; por que o Teste Fechado ainda bloqueia regiões?",
        answer:
          "Porque as faixas de Teste Fechado não herdam automaticamente países adicionados depois na Produção. É necessário adicionar os países dentro de Gerenciar faixa -> Países/regiões do Teste Fechado."
      },
      {
        question: "Perco dias do meu plano GOOtester enquanto minha faixa ainda está em revisão inicial?",
        answer:
          "Não. O contador de dias de serviço da GOOtester só inicia depois que sua faixa e o grupo `gootester-community@googlegroups.com` estão verificados e prontos para receber testadores."
      }
    ]
  },
  {
    langCode: "pt",
    nativeLangName: "Português",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/pt/guides/production-access-rejected-fix",
    title: "Acesso à Produção Recusado ('Mais testes necessários'): Plano de Recuperação Ciclo 2",
    subtitle:
      "Como reverter a recusa 'Apply for production access: More testing required' no Play Console preservando seu `applicationId`, ampliando a margem humana e comprovando iteração.",
    metaTitle: "Corrigir Acesso à Produção Recusado no Google Play — GOOtester",
    metaDescription:
      "Recupere seu app após a recusa 'Mais testes necessários' no Google Play: mantenha o applicationId, rode o Ciclo 2 com 15–25 testadores e envie updates AAB.",
    directAnswer:
      "Se o Google Play recusou seu Acesso à Produção exigindo 'Mais testes necessários', não exclua o aplicativo nem troque o `applicationId`. Execute um Ciclo 2 no mesmo pacote com 15 a 25 testadores reais por 16–24 dias, publique 2–3 atualizações `.aab` corrigindo feedbacks e documente cada `versionCode`.",
    ctaPrimaryLabel: "Iniciar recuperação Ciclo 2 ($12–$20)",
    backToHubLabel: "Voltar para a página em Português (/pt)",
    sections: [
      {
        heading: "1. Por que o Google Play exige 'Mais testes necessários' após 14 dias",
        paragraphs: [
          "Receber o aviso `More testing required` depois de aguardar duas semanas frustra qualquer desenvolvedor independente, principalmente porque o e-mail do Google não detalha qual critério específico falhou. Na prática, a revisão humana e automatizada cruza quatro indicadores simultâneos: estabilidade contínua do quórum (>=12 contas ativas sem quedas), engajamento genuíno em aparelhos reais, evolução técnica visível nos lançamentos `.aab` e respostas detalhadas nas três perguntas do formulário.",
          "Candidaturas que mantiveram apenas o `versionCode 1` intacto durante todos os 14 dias, sofreram debandada de voluntários de grupos 'test-for-test', deixaram crashes abertos no Relatório de pré-lançamento ou enviaram respostas vagas de uma linha quase sempre são encaminhadas para um segundo ciclo obrigatório."
        ],
        bullets: [
          "Audite imediatamente o Android Vitals e o Relatório de pré-lançamento em busca de crashes, ANRs ou falhas de layout.",
          "Verifique se as credenciais de teste informadas em Acesso ao app continuam funcionando sem bloqueio de 2FA.",
          "Substitua textos genéricos no formulário por registros objetivos de engenharia e testes reais."
        ]
      },
      {
        heading: "2. Por que apagar o app e criar um novo `applicationId` é uma armadilha",
        paragraphs: [
          "Um mito recorrente em fóruns sugere abandonar `com.estudio.app` e subir um novo `com.estudio.app2` para 'zerar' a recusa. Além de desperdiçar vários dias em nova revisão inicial e quebrar integrações de SHA-1 no Firebase, login Google OAuth, links profundos e assinaturas in-app, o reenvio repetido do mesmo binário com outro nome aciona sinais de abuso na conta pessoal.",
          "Permanecer no `applicationId` original joga a seu favor no Ciclo 2: o histórico acumulado de lançamentos do Ciclo 1 ao Ciclo 2 demonstra maturidade progressiva do produto perante o revisor do Google Play."
        ],
        bullets: [
          "Preserve o `applicationId` atual e continue na mesma faixa de Teste Fechado.",
          "Adicione um botão simples de 'Enviar feedback / Relatar bug' dentro do menu do aplicativo antes do Ciclo 2.",
          "Amplie a margem para 15 testadores / 16 dias ($12 Standard) ou 25 testadores / 24 dias ($20 Premium)."
        ]
      },
      {
        heading: "3. Executando o Ciclo 2 com updates `.aab` e evidências verificáveis",
        paragraphs: [
          "Antes de iniciar a nova janela, valide a estabilidade em hardware físico ARM64 (nos planos Standard e Premium da GOOtester, a verificação ADB QA de memória RAM PSS e `gfxinfo` roda em painel estritamente separado e nunca é contada como testador humano). Ao longo do Ciclo 2, lance 2 a 3 pacotes `.aab` incrementais resolvendo apontamentos reais de usabilidade, contraste, permissões ou tratamento offline.",
          "Na nova submissão do Acesso à Produção, detalhe exatamente quais `versionCode` foram publicados, quais defeitos relatados pelos testadores foram corrigidos em cada versão e confirme métricas limpas no Android Vitals. Lembre-se: apenas o Google Play decide sobre a aprovação final, portanto desconfie de qualquer fornecedor que prometa 'aprovação 100% garantida'."
        ],
        bullets: [
          "Publique atualizações `.aab` nos dias 5 e 11 do Ciclo 2 com notas de versão técnicas e específicas.",
          "Mapeie cada item de feedback recebido para o respectivo `versionCode` que entregou a correção.",
          "Responda às 3 perguntas de Produção com dados concretos de estabilidade, dispositivos e melhorias implementadas."
        ]
      }
    ],
    checklist: [
      "O `applicationId` original foi mantido intacto sem criação de pacotes duplicados.",
      "Zero crashes e zero ANRs pendentes no Android Vitals e no Relatório de pré-lançamento.",
      "Coorte do Ciclo 2 dimensionada com margem de segurança (15–25 testadores reais por 16–24 dias).",
      "Histórico de 2–3 lançamentos `.aab` documentado para fundamentar as 3 respostas do formulário."
    ],
    faqs: [
      {
        question: "Receber 'Mais testes necessários' gera punição ou strike na minha conta Google Play?",
        answer:
          "Não. Trata-se de uma exigência de validação adicional de qualidade antes da publicação pública, e não de uma violação de políticas da conta, desde que o app respeite as diretrizes do Google Play."
      },
      {
        question: "Quantos dias preciso rodar no Ciclo 2 após uma recusa de Acesso à Produção?",
        answer:
          "O Play Console exige um novo ciclo completo de 14 dias consecutivos de Teste Fechado antes de reabilitar o botão de solicitação. Recomendamos janelas de 16 dias ($12 Standard) ou 24 dias ($20 Premium) com dias de buffer."
      },
      {
        question: "O plano Premium ($20) garante que o Google Play aprovará meu app na segunda tentativa?",
        answer:
          "Nenhuma plataforma legítima pode garantir aprovação, pois a decisão pertence exclusivamente ao Google LLC. O plano Premium oferece 25 testadores humanos reais por 24 dias, rastreabilidade multi-release e ADB QA separado para maximizar a qualidade das suas evidências."
      }
    ]
  },

  // =========================================================================
  // 3. SPANISH (es — Español)
  // =========================================================================
  {
    langCode: "es",
    nativeLangName: "Español",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/es/guides/12-testers-14-days",
    title: "Guía Completa de Google Play: 12 Testers durante 14 Días (Edición 2026)",
    subtitle:
      "Manual de ingeniería para configurar el canal de Prueba Cerrada, sostener 12+ testers reales sin interrupciones, iterar builds AAB y solicitar el Acceso a Producción.",
    metaTitle: "Guía Google Play 12 Testers durante 14 Días (2026) — GOOtester",
    metaDescription:
      "Guía técnica completa sobre el requisito de 12 testers durante 14 días consecutivos en Google Play Console: Google Groups, updates AAB y Acceso a Producción.",
    directAnswer:
      "Toda cuenta personal de desarrollador en Google Play creada después del 13 de noviembre de 2023 debe completar una Prueba Cerrada con al menos 12 testers humanos activos mediante opt-in continuo durante 14 días consecutivos por cada aplicación antes de solicitar el Acceso a Producción.",
    ctaPrimaryLabel: "Iniciar campaña de 14 días ($6–$20)",
    backToHubLabel: "Volver al centro en Español (/es)",
    sections: [
      {
        heading: "1. Cómo evalúa Play Console los 14 días consecutivos de opt-in",
        paragraphs: [
          "Google Play Console supervisa el progreso de cada paquete (`applicationId`) mediante cortes diarios consecutivos. El contador oficial no arranca al subir el archivo `.aab` ni al guardar correos; únicamente empieza cuando la primera versión de Prueba Cerrada supera la revisión inicial de políticas de Google y al menos 12 cuentas Google únicas aceptan la invitación en el enlace web de opt-in.",
          "Dado que la métrica mide días ininterrumpidos y no días acumulados, operar exactamente con 12 voluntarios sin margen implica un riesgo alto: si un participante abandona el grupo o revoca su opt-in el día 10, la racha puede romperse. Contar con 15 testers durante 16 días ($12 Standard) o 25 testers durante 24 días ($20 Premium) protege tu ventana frente a bajas imprevistas."
        ],
        bullets: [
          "Los canales de Prueba Interna (Internal Testing) y Prueba Abierta no computan para desbloquear Producción.",
          "Cada nueva aplicación (`applicationId`) dentro de una cuenta personal requiere su propio ciclo independiente de 14 días.",
          "El reloj de servicio de GOOtester inicia solo tras verificar que `gootester-community@googlegroups.com` está activo en tu canal."
        ]
      },
      {
        heading: "2. Configuración sin credenciales mediante Google Groups",
        paragraphs: [
          "Compartir contraseñas o invitar desconocidos en Usuarios y permisos de Play Console expone tu cuenta a bloqueos por cuentas asociadas (Associated Account Ban). La arquitectura segura consiste en delegar el acceso de prueba mediante un único Google Group directamente en la pestaña Testers de tu pista de Prueba Cerrada.",
          "Al seleccionar Google Groups con `gootester-community@googlegroups.com`, habilitar todos los países/regiones en la pista cerrada y enviar los cambios en Resumen de publicación, conservas el 100 % de control sobre tus claves `.jks` y tu consola. Además, las pruebas automatizadas ADB QA en teléfonos físicos ARM64 (RAM PSS, `gfxinfo` jank y detección de crashes/ANR en planes Standard y Premium) se registran en un panel separado y jamás se contabilizan como testers humanos."
        ],
        bullets: [
          "Marca el botón Google Groups en Prueba Cerrada -> Testers e introduce `gootester-community@googlegroups.com`.",
          "Activa todos los países y regiones disponibles dentro del propio canal de Prueba Cerrada.",
          "Revisa Resumen de publicación (Publishing overview) para enviar cualquier cambio pendiente a revisión."
        ]
      },
      {
        heading: "3. Actualizaciones `.aab` iterativas y cuestionario de Acceso a Producción",
        paragraphs: [
          "Completar los 14 días desbloquea el formulario, pero únicamente Google Play evalúa la aplicación y decide si otorga o rechaza el Acceso a Producción. Los revisores verifican que la prueba haya servido para depurar fallos reales en lugar de dejar el `versionCode 1` inmóvil durante dos semanas.",
          "Publica entre 2 y 3 versiones `.aab` incrementales (`v1.0.0 → v1.0.1 → v1.0.2`) resolviendo reportes concretos de interfaz, permisos o bordes de pantalla en Android 15/16, mantén cero cierres inesperados en Android Vitals y documenta cada mejora técnica en las tres preguntas del cuestionario de producción."
        ],
        bullets: [
          "Despliega al menos 2 actualizaciones `.aab` con notas de versión detalladas durante la ventana de 14 días.",
          "Configura credenciales de prueba funcionales en Acceso a la app si tu aplicación solicita inicio de sesión.",
          "Cita los `versionCode` exactos y errores corregidos al redactar tu solicitud de Acceso a Producción."
        ]
      }
    ],
    checklist: [
      "La versión `.aab` en Prueba Cerrada muestra el estado 'Disponible para los testers seleccionados'.",
      "El grupo `gootester-community@googlegroups.com` está configurado en Google Groups y todos los países están activos.",
      "No quedan cambios retenidos en Resumen de publicación ni en Publicación administrada.",
      "Existe un plan de 2–3 actualizaciones `versionCode` con monitoreo limpio en Android Vitals."
    ],
    faqs: [
      {
        question: "¿GOOtester garantiza al 100 % la aprobación del Acceso a Producción?",
        answer:
          "No. Solo Google Play evalúa cada aplicación y toma la decisión final de Acceso a Producción. GOOtester coordina testers humanos reales, separa las métricas de ADB QA y estructura tus evidencias sin falsas garantías ni reseñas compradas."
      },
      {
        question: "¿El diagnóstico automatizado ADB QA en móviles físicos cuenta dentro de los 12 testers?",
        answer:
          "Nunca. Las ejecuciones ADB QA sobre dispositivos ARM64 reales en los planes Standard ($12) y Premium ($20) se reportan de forma estrictamente separada y jamás suman al cupo de testers humanos."
      },
      {
        question: "¿Cuándo empieza a correr el tiempo de servicio de mi campaña en GOOtester?",
        answer:
          "Jamás en el momento del pago. Nuestro contador comienza únicamente cuando se verifica que el Google Group `gootester-community@googlegroups.com` y el enlace de opt-in están operativos en Play Console."
      }
    ]
  },
  {
    langCode: "es",
    nativeLangName: "Español",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/es/guides/fix-item-not-found-404",
    title: "Cómo Solucionar el Error HTTP 404 y 'Elemento no encontrado' en Prueba Cerrada de Google Play",
    subtitle:
      "Diagnóstico paso a paso cuando el enlace `play.google.com/apps/testing/<paquete>` devuelve error 404 en el navegador o Play Store muestra 'Elemento no encontrado'.",
    metaTitle: "Solucionar Error 404 y Elemento No Encontrado en Google Play — GOOtester",
    metaDescription:
      "Corrige el error HTTP 404 en el link de opt-in y 'Elemento no encontrado' en Prueba Cerrada de Google Play: Resumen de publicación, países y Google Groups.",
    directAnswer:
      "El error HTTP 404 o 'Elemento no encontrado' en el enlace de Prueba Cerrada de Google Play se debe a cuatro causas habituales: abrir la URL en modo incógnito sin sesión autorizada, cambios sin enviar en Resumen de publicación, países excluidos en la pista cerrada o revisión inicial pendiente.",
    ctaPrimaryLabel: "Verificar canal e iniciar 14 días ($6–$20)",
    backToHubLabel: "Volver al centro en Español (/es)",
    sections: [
      {
        heading: "1. Por qué Google Play devuelve HTTP 404 en ventanas de incógnito",
        paragraphs: [
          "Muchos desarrolladores copian el enlace web de opt-in (`https://play.google.com/apps/testing/com.example.app`) recién generado en Play Console, lo abren en una pestaña de incógnito para comprobarlo y ven una pantalla de error HTTP 404. Este comportamiento es por diseño de seguridad: Google oculta los paquetes privados tras un 404 ante cualquier navegador sin sesión autenticada perteneciente al Google Group autorizado.",
          "Por ello, las comprobaciones anónimas siempre devuelven 404. Solo existe un fallo de configuración cuando un usuario autenticado que sí pertenece a `gootester-community@googlegroups.com` sigue viendo 404 en la web o recibe 'Elemento no encontrado' al pulsar descargar en Google Play Store."
        ],
        bullets: [
          "No utilices pestañas de incógnito ni herramientas sin sesión para comprobar tu URL de Prueba Cerrada.",
          "Verifica que compartes el enlace `play.google.com/apps/testing/<paquete>` y no una ruta interna de Play Console.",
          "Confirma que el móvil Android tenga activa en Play Store exactamente la misma cuenta Google que aceptó el opt-in."
        ]
      },
      {
        heading: "2. Desbloqueo de cambios en Resumen de publicación y Publicación administrada",
        paragraphs: [
          "En más del 70 % de los casos, el desarrollador añadió `gootester-community@googlegroups.com` en la pestaña Testers y pulsó Guardar, pero olvidó entrar en Resumen de publicación (Publishing overview) en el menú izquierdo para pulsar Enviar cambios a revisión (Send changes for review). Hasta que ese lote se aprueba, Google Play mantiene inactiva la lista del grupo.",
          "Asimismo, si tienes activada la Publicación administrada (Managed publishing), los cambios ya aprobados quedan retenidos en una cola manual hasta que pulses Publicar cambios. Desactiva Publicación administrada durante la fase de prueba cerrada para que las actualizaciones se propaguen de inmediato."
        ],
        bullets: [
          "Entra en Resumen de publicación y envía todos los lotes pendientes a revisión de Google.",
          "Revisa si Publicación administrada está reteniendo cambios aprobados sin publicar.",
          "Comprueba que el estado del lanzamiento `.aab` diga 'Disponible para los testers seleccionados'."
        ]
      },
      {
        heading: "3. Solución a 'Elemento no encontrado' por restricción de Países/Regiones",
        paragraphs: [
          "Cuando el enlace web permite aceptar la invitación pero la app Google Play Store del teléfono muestra 'Elemento no encontrado' (Item not found), el origen casi siempre está en la matriz geográfica del canal. Las pistas de Prueba Cerrada no heredan automáticamente los países que agregues después al canal de Producción.",
          "Dirígete a Prueba cerrada -> Administrar pista -> Países o regiones, selecciona los más de 170 países disponibles, guarda y envía la modificación en Resumen de publicación. Si tu aplicación es de pago, configúrala temporalmente como gratuita durante la prueba cerrada para evitar bloqueos de facturación internacional."
        ],
        bullets: [
          "Habilita todos los países y regiones explícitamente dentro de la pista activa de Prueba Cerrada.",
          "En caso de caché persistente tras aceptar el opt-in, borra la caché de Google Play Store (`com.android.vending`) en el teléfono.",
          "El reloj de servicio de GOOtester aguarda hasta que tu URL y grupo estén verificados sin errores."
        ]
      }
    ],
    checklist: [
      "El selector 'Google Groups' está activo en Testers con el correo exacto `gootester-community@googlegroups.com`.",
      "Los 170+ países y regiones están habilitados dentro de la pista de Prueba Cerrada.",
      "Resumen de publicación no muestra cambios pendientes de envío ni retenidos por Publicación administrada.",
      "El tester usa la misma cuenta Google tanto en el navegador web de opt-in como en la app Play Store."
    ],
    faqs: [
      {
        question: "¿Cuánto tarda Google Play en activar el enlace de Prueba Cerrada por primera vez?",
        answer:
          "En aplicaciones nuevas de cuentas personales, la revisión inicial de políticas suele tardar entre 24 horas y 5 días hábiles. El enlace web se activa en cuanto la versión pasa a estar disponible para los testers."
      },
      {
        question: "¿Por qué los testers extranjeros ven 'Elemento no encontrado' si ya añadí países en Producción?",
        answer:
          "Porque cada pista de Prueba Cerrada gestiona su propia lista de Países/regiones de forma independiente. Debes habilitar todos los países directamente en la configuración de la pista cerrada."
      },
      {
        question: "¿Se consumen días de mi plan GOOtester mientras soluciono el error 404?",
        answer:
          "No. El contador de servicio de GOOtester empieza únicamente después de verificar que `gootester-community@googlegroups.com` y tu pista de Prueba Cerrada están listos."
      }
    ]
  },
  {
    langCode: "es",
    nativeLangName: "Español",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/es/guides/production-access-rejected-fix",
    title: "Acceso a Producción Rechazado ('Se necesitan más pruebas'): Guía de Recuperación Ciclo 2",
    subtitle:
      "Plan forense para superar el rechazo 'Apply for production access: More testing required' conservando tu `applicationId`, ampliando el margen humano e iterando versiones AAB.",
    metaTitle: "Solucionar Acceso a Producción Rechazado en Google Play — GOOtester",
    metaDescription:
      "Supera el rechazo 'Se necesitan más pruebas' (More testing required) en Google Play: conserva tu applicationId, usa 15–25 testers y publica mejoras AAB reales.",
    directAnswer:
      "Ante un rechazo de Acceso a Producción por 'Se necesitan más pruebas', no elimines tu app ni cambies el `applicationId`. Ejecuta un Ciclo 2 sobre el mismo paquete con 15 a 25 testers reales durante 16–24 días, publica 2–3 actualizaciones `.aab` basadas en feedback y detalla cada `versionCode`.",
    ctaPrimaryLabel: "Lanzar recuperación Ciclo 2 ($12–$20)",
    backToHubLabel: "Volver al centro en Español (/es)",
    sections: [
      {
        heading: "1. Qué evalúa realmente Google Play al indicar 'Se necesitan más pruebas'",
        paragraphs: [
          "Recibir `More testing required` tras dos semanas de espera resulta frustrante porque Google omite deliberadamente una lista detallada de fallos para evitar manipulaciones. Cuando Play Console deniega la primera solicitud, exige completar un segundo ciclo consecutivo de 14 días de Prueba Cerrada antes de volver a habilitar el botón de solicitud.",
          "En la práctica, los revisores cruzan cuatro señales: continuidad sin caídas por debajo de 12 testers, uso real en dispositivos variados frente a granjas de bots o intercambios 'test-for-test' superficiales, historial de actualizaciones `versionCode` durante la ventana y respuestas técnicas concretas a las tres preguntas del formulario."
        ],
        bullets: [
          "Inspecciona Android Vitals y el Informe previo al lanzamiento para corregir cualquier crash, ANR o recorte visual.",
          "Comprueba que las credenciales de demostración en Acceso a la app sigan operativas para el revisor.",
          "Descarta respuestas genéricas de una frase y documenta cambios medibles de ingeniería."
        ]
      },
      {
        heading: "2. Por qué borrar la app y cambiar el `applicationId` empeora la situación",
        paragraphs: [
          "En foros circula el mal consejo de borrar `com.estudio.app` y crear `com.estudio.app2` tras un rechazo. Además de perder días en otra revisión desde cero y romper certificados SHA-1 de Firebase, OAuth, compras integradas y enlaces profundos, subir repetidamente el mismo binario bajo distintos nombres activa alertas antifraude en Play Console.",
          "Mantener tu `applicationId` original juega a tu favor en el Ciclo 2: la secuencia continua de compilaciones (`versionCode 1` hasta `versionCode 6`) demuestra al revisor una evolución rigurosa del producto."
        ],
        bullets: [
          "Conserva intacto tu `applicationId` y tu pista actual de Prueba Cerrada.",
          "Añade un botón sencillo de 'Enviar comentarios / Reportar error' dentro de Ajustes antes del Ciclo 2.",
          "Aumenta la cohorte a 15 testers / 16 días ($12 Standard) o 25 testers / 24 días ($20 Premium) para blindar la continuidad."
        ]
      },
      {
        heading: "3. Ejecución del Ciclo 2 con actualizaciones `.aab` y respuestas con evidencia",
        paragraphs: [
          "Antes del Día 1 del Ciclo 2, verifica la estabilidad en dispositivos físicos ARM64 (en los planes Standard y Premium de GOOtester, la auditoría ADB QA de RAM PSS y `gfxinfo` se registra en un panel completamente separado y jamás se suma a los testers humanos). Durante el ciclo, despliega 2 o 3 paquetes `.aab` nuevos resolviendo problemas reportados por los participantes.",
          "Al volver a postular a Producción, cita en tus respuestas cada `versionCode` publicado, qué defectos de interfaz o lógica corrigió y confirma tasa 0 % de errores en Android Vitals. Recuerda siempre que solo Google Play decide la aprobación final; huye de cualquiera que prometa 'aprobación 100 % garantizada'."
        ],
        bullets: [
          "Publica actualizaciones `.aab` alrededor de los días 5 y 11 con notas de lanzamiento descriptivas.",
          "Vincula cada mejora implementada con el `versionCode` exacto dentro de la pregunta 2 del cuestionario.",
          "Mantén aislamiento total de seguridad usando solo `gootester-community@googlegroups.com` sin ceder permisos de consola."
        ]
      }
    ],
    checklist: [
      "Se mantiene el `applicationId` original sin duplicar fichas en Play Console.",
      "Se resolvieron todos los errores del Informe previo al lanzamiento y Android Vitals.",
      "El Ciclo 2 cuenta con margen de 15–25 testers humanos reales y días de reserva.",
      "Las respuestas del formulario citan de 2 a 3 lanzamientos `.aab` reales con mejoras verificables."
    ],
    faqs: [
      {
        question: "¿Un rechazo por 'Se necesitan más pruebas' cuenta como infracción en mi cuenta?",
        answer:
          "No. Es un requisito operativo de validación previa al lanzamiento público, no una sanción de políticas, siempre que tu aplicación cumpla las normas de contenido y seguridad de Google Play."
      },
      {
        question: "¿Cuántos días dura el segundo ciclo tras un rechazo de Acceso a Producción?",
        answer:
          "Google Play solicita otro ciclo íntegro de 14 días consecutivos de Prueba Cerrada antes de desbloquear nuevamente la solicitud. Recomendamos usar 16 días ($12 Standard) o 24 días ($20 Premium) para incluir margen."
      },
      {
        question: "¿El plan Premium ($20) garantiza que Google Play aprobará el Ciclo 2?",
        answer:
          "Ningún servicio honesto puede prometer aprobación porque Google LLC tiene la autoridad exclusiva. El plan Premium aporta 25 testers reales por 24 días, trazabilidad multi-versión y ADB QA separado para respaldar tu solicitud con datos reales."
      }
    ]
  },

  // =========================================================================
  // 4. INDONESIAN (id — Bahasa Indonesia)
  // =========================================================================
  {
    langCode: "id",
    nativeLangName: "Bahasa Indonesia",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/id/guides/12-testers-14-days",
    title: "Panduan Lengkap Google Play 12 Tester Selama 14 Hari (Edisi 2026)",
    subtitle:
      "Langkah teknis menyiapkan track Pengujian Tertutup, menjaga kontinuitas opt-in 12+ tester manusia tanpa putus, merilis update AAB, dan mengajukan Akses Produksi.",
    metaTitle: "Panduan Google Play 12 Tester 14 Hari Lengkap (2026) — GOOtester",
    metaDescription:
      "Panduan teknis aturan Google Play 12 tester selama 14 hari berturut-turut: konfigurasi Google Groups, kontinuitas opt-in, update AAB, dan Akses Produksi.",
    directAnswer:
      "Setiap akun developer pribadi Google Play yang dibuat setelah 13 November 2023 wajib menjalankan Pengujian Tertutup dengan minimal 12 tester manusia aktif yang melakukan opt-in tanpa putus selama 14 hari berturut-turut pada setiap aplikasi sebelum tombol pengajuan Akses Produksi terbuka.",
    ctaPrimaryLabel: "Mulai kampanye 14 hari ($6–$20)",
    backToHubLabel: "Kembali ke halaman Bahasa Indonesia (/id)",
    sections: [
      {
        heading: "1. Cara kerja penghitung 14 hari berturut-turut di Play Console",
        paragraphs: [
          "Google Play Console mengevaluasi kepatuhan pengujian tertutup per paket (`applicationId`) dalam interval harian berurutan. Hitungan resmi Google tidak dimulai saat Anda mengunggah bundel `.aab` atau menyimpan daftar grup, melainkan baru berjalan setelah rilis awal lulus peninjauan kebijakan Google dan minimal 12 akun Google unik menyetujui undangan pada tautan Web Opt-in.",
          "Karena sistem menghitung hari berturut-turut, menjalankan pengujian tepat di angka 12 orang sangat rentan: jika satu relawan keluar grup atau membatalkan opt-in pada hari ke-10, rangkaian hari bisa terputus. Menggunakan margin aman seperti 15 tester selama 16 hari ($12 Standard) atau 25 tester selama 24 hari ($20 Premium) menjaga kuorum tetap stabil di atas batas minimum."
        ],
        bullets: [
          "Track Pengujian Internal (Internal Testing) dan Pengujian Terbuka tidak dihitung untuk membuka Akses Produksi.",
          "Setiap aplikasi baru (`applicationId`) pada akun pribadi wajib menuntaskan siklus 14 harinya sendiri.",
          "Jam layanan GOOtester baru dimulai setelah konfigurasi Google Group `gootester-community@googlegroups.com` terverifikasi aktif."
        ]
      },
      {
        heading: "2. Delegasi aman lewat Google Groups tanpa berbagi akses login",
        paragraphs: [
          "Memberikan kata sandi atau mengundang pihak luar ke menu Pengguna dan izin (Users and permissions) di Play Console berisiko memicu pemblokiran akun terkait (Associated Account Ban). Pendekatan standar yang aman adalah menautkan satu alamat Google Groups langsung di tab Penguji (Testers) pada track Pengujian Tertutup.",
          "Cukup pilih Google Groups, masukkan `gootester-community@googlegroups.com`, aktifkan seluruh negara di bagian Negara/wilayah, lalu kirim perubahan melalui Ringkasan publikasi (Publishing overview). Kunci tanda tangan `.jks` dan akun Anda tetap 100% di tangan Anda, sementara pengujian otomatis ADB QA di HP ARM64 fisik (RAM PSS, `gfxinfo` jank, cek crash/ANR) dicatat di panel terpisah dan tidak pernah dihitung sebagai tester manusia."
        ],
        bullets: [
          "Pilih opsi Google Groups pada tab Testers dan ketik tepat `gootester-community@googlegroups.com`.",
          "Aktifkan semua 170+ negara/wilayah langsung di pengaturan track Pengujian Tertutup.",
          "Buka Ringkasan publikasi dan klik Kirim perubahan untuk ditinjau agar grup segera aktif."
        ]
      },
      {
        heading: "3. Iterasi rilis `.aab` dan penyusunan bukti Akses Produksi",
        paragraphs: [
          "Menyelesaikan 14 hari baru membuka formulir pengajuan; keputusan akhir untuk menyetujui atau menolak Akses Produksi sepenuhnya berada di tangan Google Play. Peninjau Google memeriksa apakah Anda benar-benar melakukan perbaikan berdasarkan masukan penguji atau hanya membiarkan `versionCode 1` diam tanpa pembaruan.",
          "Selama periode pengujian, luncurkan 2 hingga 3 pembaruan `.aab` (`v1.0.0 → v1.0.1 → v1.0.2`) yang memperbaiki kendala antarmuka atau alur pengguna, pastikan Android Vitals bebas crash/ANR, lalu cantumkan rincian `versionCode` tersebut secara spesifik pada 3 pertanyaan kuesioner Akses Produksi."
        ],
        bullets: [
          "Unggah minimal 2 pembaruan `.aab` dengan catatan rilis (release notes) yang jelas selama masa uji.",
          "Sediakan akun login demo yang valid di menu Akses aplikasi jika aplikasi memiliki halaman masuk.",
          "Sebutkan nomor `versionCode` dan daftar bug yang diperbaiki saat mengisi formulir Akses Produksi."
        ]
      }
    ],
    checklist: [
      "Rilis `.aab` di Pengujian Tertutup sudah berstatus 'Tersedia untuk penguji yang dipilih'.",
      "Google Groups `gootester-community@googlegroups.com` sudah tersimpan dan seluruh negara telah diaktifkan pada track.",
      "Tidak ada perubahan yang tertahan di Ringkasan publikasi atau Publikasi terkelola.",
      "Jadwal 2–3 update `versionCode` telah disiapkan dengan metrik crash/ANR 0% di Android Vitals."
    ],
    faqs: [
      {
        question: "Apakah GOOtester menjamin 100% persetujuan Akses Produksi Google Play?",
        answer:
          "Tidak. Hanya Google Play yang berwenang menilai kualitas aplikasi dan memutuskan Akses Produksi. GOOtester menyediakan koordinasi tester manusia nyata, diagnostik ADB terpisah, dan dokumentasi bukti yang jujur tanpa ulasan palsu."
      },
      {
        question: "Apakah pengujian otomatis ADB QA di perangkat fisik dihitung sebagai tester manusia?",
        answer:
          "Sama sekali tidak. Diagnostik ADB QA pada ponsel ARM64 fisik di paket Standard ($12) dan Premium ($20) dipisahkan secara ketat di panel Automated QA dan tidak pernah masuk hitungan 12–25 tester manusia."
      },
      {
        question: "Kapan durasi layanan GOOtester mulai berjalan?",
        answer:
          "Tidak pernah saat checkout pembayaran. Penghitung waktu layanan kami hanya dimulai setelah pengaturan Google Group `gootester-community@googlegroups.com` pada track Anda diverifikasi siap."
      }
    ]
  },
  {
    langCode: "id",
    nativeLangName: "Bahasa Indonesia",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/id/guides/fix-item-not-found-404",
    title: "Cara Mengatasi Error HTTP 404 & 'Item tidak ditemukan' pada Link Closed Testing Google Play",
    subtitle:
      "Panduan diagnostik saat tautan `play.google.com/apps/testing/<paket>` menampilkan HTTP 404 di browser atau Play Store memunculkan 'Item tidak ditemukan'.",
    metaTitle: "Cara Mengatasi Error 404 & Item Tidak Ditemukan Play Console — GOOtester",
    metaDescription:
      "Atasi error HTTP 404 pada link opt-in dan 'Item tidak ditemukan' (Item not found) di Closed Testing Google Play: Publishing Overview, negara, dan Google Groups.",
    directAnswer:
      "Error HTTP 404 atau 'Item tidak ditemukan' pada tautan Closed Testing Google Play umumnya disebabkan oleh empat hal: membuka tautan di mode penyamaran tanpa login grup, perubahan belum dikirim di Ringkasan publikasi, wilayah negara belum diaktifkan, atau rilis awal masih ditinjau.",
    ctaPrimaryLabel: "Verifikasi track & mulai 14 hari ($6–$20)",
    backToHubLabel: "Kembali ke halaman Bahasa Indonesia (/id)",
    sections: [
      {
        heading: "1. Mengapa Google Play sengaja menampilkan HTTP 404 di mode Incognito",
        paragraphs: [
          "Banyak developer panik ketika menyalin URL Web Opt-in (`https://play.google.com/apps/testing/com.example.app`) dari Play Console, membukanya di jendela penyamaran (Incognito), dan melihat halaman putih HTTP 404. Perilaku ini memang dirancang Google demi keamanan: semua URL pengujian tertutup disembunyikan di balik kode 404 bagi sesi tanpa login yang terdaftar di Google Group agar nama paket rahasia tidak bisa ditebak publik.",
          "Oleh karena itu, pengecekan tanpa login pasti menghasilkan 404. Masalah konfigurasi baru benar-benar terjadi apabila akun Google yang sudah tergabung dalam `gootester-community@googlegroups.com` tetap melihat 404 di halaman opt-in atau mendapati 'Item tidak ditemukan' saat membuka aplikasi Google Play Store."
        ],
        bullets: [
          "Jangan menguji tautan opt-in menggunakan tab Incognito atau pemindai URL tanpa autentikasi.",
          "Pastikan tautan berformat `play.google.com/apps/testing/<paket>`, bukan URL dashboard internal Play Console.",
          "Pastikan akun Google yang aktif di aplikasi Play Store HP sama persis dengan akun saat klik opt-in di web."
        ]
      },
      {
        heading: "2. Mengirim perubahan tertahan di Ringkasan Publikasi & Publikasi Terkelola",
        paragraphs: [
          "Lebih dari 70% kasus tautan 404 terjadi karena developer sudah memasukkan `gootester-community@googlegroups.com` di tab Penguji lalu menekan Simpan, namun lupa membuka menu Ringkasan publikasi (Publishing overview) di bilah kiri untuk menekan tombol Kirim perubahan untuk ditinjau (Send changes for review). Selama perubahan masih tertahan di draf, server Play Store belum mengenali grup penguji Anda.",
          "Selain itu, periksa apakah fitur Publikasi terkelola (Managed publishing) sedang aktif. Jika aktif, pembaruan yang sudah disetujui Google sekalipun tidak akan tayang sampai Anda menekan Publikasikan perubahan secara manual."
        ],
        bullets: [
          "Buka Ringkasan publikasi dan kirim seluruh antrean perubahan yang menunggu peninjauan.",
          "Matikan Publikasi terkelola selama masa pengujian tertutup atau rilis manual perubahan yang sudah disetujui.",
          "Pastikan status rilis `.aab` sudah berubah menjadi hijau 'Tersedia untuk penguji yang dipilih'."
        ]
      },
      {
        heading: "3. Memperbaiki 'Item tidak ditemukan' akibat pembatasan Negara/Wilayah",
        paragraphs: [
          "Apabila penguji berhasil mengeklik 'Jadilah penguji' di web tetapi aplikasi Google Play Store di ponsel menampilkan 'Item tidak ditemukan' (Item not found), penyebab utamanya adalah pengaturan Negara/wilayah pada track Pengujian Tertutup. Track tertutup tidak otomatis mewarisi daftar negara yang baru Anda tambahkan belakangan di track Produksi.",
          "Masuklah ke Pengujian tertutup -> Kelola track -> Negara/wilayah, tambahkan seluruh 170+ negara yang tersedia, simpan, lalu kirim pembaruan tersebut lewat Ringkasan publikasi. Jika aplikasi Anda berbayar, ubah sementara menjadi gratis selama pengujian agar tidak terhalang metode pembayaran lintas negara."
        ],
        bullets: [
          "Aktifkan semua negara dan wilayah langsung di dalam track Pengujian Tertutup yang aktif.",
          "Bersihkan cache aplikasi Google Play Store (`com.android.vending`) di ponsel bila masih tersangkut setelah opt-in.",
          "Jam layanan GOOtester tetap aman dan baru berjalan setelah tautan opt-in terverifikasi normal."
        ]
      }
    ],
    checklist: [
      "Opsi 'Google Groups' dipilih pada tab Penguji dengan alamat tepat `gootester-community@googlegroups.com`.",
      "Seluruh 170+ negara/wilayah telah diaktifkan pada pengaturan track Pengujian Tertutup.",
      "Tidak ada antrean perubahan yang belum dikirim di halaman Ringkasan publikasi.",
      "Akun Google di browser opt-in dan aplikasi Play Store perangkat sudah identik."
    ],
    faqs: [
      {
        question: "Berapa lama peninjauan awal track Closed Testing pertama kali di Google Play?",
        answer:
          "Untuk aplikasi baru pada akun developer pribadi, peninjauan kebijakan pertama biasanya memerlukan waktu 24 jam hingga 5 hari kerja sebelum tautan opt-in aktif sepenuhnya."
      },
      {
        question: "Mengapa tester luar negeri tetap melihat 'Item not found' padahal Produksi sudah semua negara?",
        answer:
          "Karena track Pengujian Tertutup memiliki tabel Negara/wilayah sendiri yang terpisah dari Produksi. Anda wajib menambahkan semua negara langsung di dalam pengaturan track tertutup."
      },
      {
        question: "Apakah masa aktif paket GOOtester berkurang saat saya memperbaiki error 404?",
        answer:
          "Tidak. Waktu layanan GOOtester baru dihitung setelah konfigurasi Google Group `gootester-community@googlegroups.com` dan track Anda diverifikasi siap."
      }
    ]
  },
  {
    langCode: "id",
    nativeLangName: "Bahasa Indonesia",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/id/guides/production-access-rejected-fix",
    title: "Akses Produksi Ditolak ('Perlu pengujian lebih lanjut'): Panduan Pemulihan Siklus 2",
    subtitle:
      "Strategi teknis memulihkan penolakan 'Apply for production access: More testing required' tanpa menghapus `applicationId`, dengan margin tester lebih kuat dan riwayat update AAB.",
    metaTitle: "Solusi Akses Produksi Ditolak (More Testing Required) — GOOtester",
    metaDescription:
      "Cara mengatasi penolakan Akses Produksi Google Play 'More testing required': pertahankan applicationId, jalankan Siklus 2 15–25 tester, dan rilis update AAB.",
    directAnswer:
      "Jika pengajuan Akses Produksi ditolak dengan status 'Perlu pengujian lebih lanjut' (More testing required), jangan hapus aplikasi atau mengganti `applicationId`. Jalankan Siklus 2 pada paket yang sama dengan 15–25 tester nyata selama 16–24 hari, rilis 2–3 update `.aab`, dan rinci perubahan tiap `versionCode`.",
    ctaPrimaryLabel: "Mulai pemulihan Siklus 2 ($12–$20)",
    backToHubLabel: "Kembali ke halaman Bahasa Indonesia (/id)",
    sections: [
      {
        heading: "1. Memahami alasan sebenarnya di balik 'More testing required'",
        paragraphs: [
          "Menerima pesan `More testing required` setelah menunggu dua minggu penuh sering membuat developer bingung karena email Google tidak merinci poin kegagalan secara spesifik. Saat pengajuan pertama ditolak, Play Console mewajibkan satu siklus pengujian tertutup tambahan (14 hari berturut-turut lagi) sebelum tombol pengajuan kembali aktif.",
          "Peninjau Google umumnya menilai empat sinyal sekaligus: kestabilan jumlah tester aktif (>=12 akun tanpa anjlok di tengah jalan), aktivitas instalasi nyata dibanding grup saling-tes yang langsung menghapus aplikasi, adanya iterasi perbaikan `.aab` selama masa uji, serta kedalaman jawaban teknis pada 3 pertanyaan pengajuan Akses Produksi."
        ],
        bullets: [
          "Periksa Android Vitals dan Laporan pra-peluncuran untuk memastikan 0 crash, 0 ANR, dan tidak ada bug tampilan.",
          "Pastikan akun uji coba di menu Akses aplikasi tetap aktif dan mudah diakses tim peninjau Google.",
          "Hindari jawaban satu kalimat klise; siapkan bukti perubahan teknis yang terukur."
        ]
      },
      {
        heading: "2. Mengapa menghapus aplikasi dan mengganti `applicationId` justru berbahaya",
        paragraphs: [
          "Saran keliru di forum sering menyuruh developer membuang `com.studio.app` lalu mengunggah ulang sebagai `com.studio.app2`. Tindakan ini membuang waktu peninjauan awal lagi, merusak konfigurasi SHA-1 Firebase, login OAuth, dan sistem pembayaran, sekaligus memicu kecurigaan sistem anti-spam Play Console akibat unggahan biner identik berulang kali.",
          "Tetap menggunakan `applicationId` asli justru memperkuat posisi Anda di Siklus 2: urutan `versionCode` yang berkesinambungan dari Siklus 1 hingga Siklus 2 membuktikan kepada peninjau bahwa Anda sungguh-sungguh menyempurnakan kualitas aplikasi."
        ],
        bullets: [
          "Pertahankan `applicationId` dan track Pengujian Tertutup yang sudah ada.",
          "Tambahkan menu sederhana 'Kirim Masukan / Lapor Bug' di dalam aplikasi sebelum memulai Siklus 2.",
          "Tingkatkan kuota ke 15 tester / 16 hari ($12 Standard) atau 25 tester / 24 hari ($20 Premium) agar aman dari dropout."
        ]
      },
      {
        heading: "3. Menjalankan Siklus 2 dengan update `.aab` dan bukti jawaban terstruktur",
        paragraphs: [
          "Sebelum hari pertama Siklus 2, pastikan aplikasi stabil di perangkat ARM64 fisik (pada paket Standard dan Premium GOOtester, metrik ADB QA seperti RAM PSS dan `gfxinfo` dipantau di panel terpisah dan tidak pernah dihitung sebagai tester manusia). Selama siklus berjalan, rilis 2 sampai 3 pembaruan `.aab` untuk menuntaskan masukan nyata dari penguji.",
          "Saat mengajukan ulang Akses Produksi, tuliskan secara eksplisit nomor `versionCode` yang dirilis, bug UI atau logika apa saja yang diperbaiki pada masing-masing versi, serta konfirmasi stabilitas Android Vitals. Ingatlah bahwa hanya Google Play yang memutuskan persetujuan akhir — hindari pihak mana pun yang mengklaim 'jaminan lolos 100%'."
        ],
        bullets: [
          "Rilis update `.aab` bertahap sekitar hari ke-5 dan hari ke-11 lengkap dengan catatan rilis teknis.",
          "Hubungkan setiap poin masukan penguji dengan nomor `versionCode` perbaikan di jawaban formulir.",
          "Gunakan delegasi aman `gootester-community@googlegroups.com` tanpa pernah menyerahkan izin admin Play Console."
        ]
      }
    ],
    checklist: [
      "`applicationId` asli tetap dipertahankan tanpa membuat duplikat aplikasi baru.",
      "Seluruh error pada Laporan pra-peluncuran dan Android Vitals sudah diperbaiki tuntas.",
      "Siklus 2 berjalan dengan margin aman 15–25 tester manusia nyata selama 16–24 hari.",
      "Tiga jawaban formulir Akses Produksi telah memuat rincian 2–3 rilis `versionCode` nyata."
    ],
    faqs: [
      {
        question: "Apakah penolakan 'More testing required' membahayakan reputasi akun Play Console saya?",
        answer:
          "Tidak. Status tersebut adalah permintaan pengujian tambahan sebelum rilis publik, bukan pelanggaran kebijakan (policy strike), selama aplikasi Anda mematuhi aturan konten dan privasi Google Play."
      },
      {
        question: "Berapa hari saya harus mengulang pengujian pada Siklus 2?",
        answer:
          "Play Console mewajibkan 14 hari berturut-turut pengujian tertutup tambahan sebelum tombol pendaftaran terbuka kembali. Paket Standard (16 hari) atau Premium (24 hari) memberi cadangan hari buffer yang aman."
      },
      {
        question: "Apakah paket Premium ($20) menjamin aplikasi pasti disetujui pada Siklus 2?",
        answer:
          "Tidak ada platform jujur yang dapat menjamin persetujuan karena Google LLC memegang kewenangan tunggal. Paket Premium menyediakan 25 tester nyata selama 24 hari, pelacakan multi-rilis, dan ADB QA terpisah untuk memperkuat bukti pengajuan Anda."
      }
    ]
  },

  // =========================================================================
  // 5. TURKISH (tr — Türkçe)
  // =========================================================================
  {
    langCode: "tr",
    nativeLangName: "Türkçe",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/tr/guides/12-testers-14-days",
    title: "Google Play 14 Gün 12 Test Kullanıcısı Tam Uyum Rehberi (2026)",
    subtitle:
      "Bireysel geliştirici hesaplarında Kapalı Test kanalını doğru yapılandırma, kesintisiz 14 gün 12+ gerçek katılımcı sürekliliği, AAB sürüm güncellemeleri ve Üretim Erişimi hazırlığı.",
    metaTitle: "Google Play 14 Gün 12 Test Kullanıcısı Tam Rehberi — GOOtester",
    metaDescription:
      "Google Play Console 14 gün kesintisiz 12 test kullanıcısı kuralı için teknik rehber: Google Grubu kurulumu, AAB güncellemeleri ve Üretim Erişimi başvurusu.",
    directAnswer:
      "13 Kasım 2023 sonrasında açılan tüm bireysel Google Play geliştirici hesapları, Üretim Erişimi başvuru düğmesinin kilidini açmak için yayınlayacakları her yeni Android uygulamasında en az 12 gerçek insan test kullanıcısının kesintisiz 14 ardışık gün boyunca aktif Kapalı Test kanalında opt-in durumunda kalmasını sağlamak zorundadır.",
    ctaPrimaryLabel: "14 günlük kampanyayı başlat ($6–$20)",
    backToHubLabel: "Türkçe ana sayfasına dön (/tr)",
    sections: [
      {
        heading: "1. Play Console 14 günlük kesintisiz süreklilik sayacı nasıl çalışır?",
        paragraphs: [
          "Google Play Console kapalı test ilerlemesini her paket kimliği (`applicationId`) için ardışık 24 saatlik dilimler halinde denetler. Resmi sayaç `.aab` dosyasını yüklediğinizde veya e-posta listesini kaydettiğinizde başlamaz; önce ilk Kapalı Test sürümünüzün Google politika incelemesinden onay alması ve ardından en az 12 farklı Google hesabının web katılım (opt-in) bağlantısını onaylaması gerekir.",
          "Sayaç toplam günleri değil kesintisiz günleri ölçtüğü için tam 12 kişiyle sıfır hata payıyla ilerlemek ciddi risk taşır: 11. günde tek bir gönüllünün gruptan çıkması veya katılımı iptal etmesi seriyi bozabilir. 15 testçi / 16 gün ($12 Standard) veya 25 testçi / 24 gün ($20 Premium) gibi güvenlik marjlı kotalar bu kopma riskini ortadan kaldırır."
        ],
        bullets: [
          "Dahili Test (Internal Testing) ve Açık Test kanalları 12 testçi / 14 gün barajına kesinlikle sayılmaz.",
          "Bireysel hesaptaki her yeni `applicationId` kendi bağımsız 14 günlük kapalı test sürecini tamamlamalıdır.",
          "GOOtester hizmet sayacı yalnızca `gootester-community@googlegroups.com` Google Grubu doğrulandıktan sonra başlar."
        ]
      },
      {
        heading: "2. Şifre veya yetki paylaşmadan Google Grubu ile güvenli kurulum",
        paragraphs: [
          "Play Console içindeki Kullanıcılar ve İzinler bölümünden tanımadığınız üçüncü taraflara yetki vermek hesabınızı İlişkili Hesap Kapatma (Associated Account Ban) tehlikesine sokar. Doğru mühendislik yöntemi, Kapalı Test kanalının Test Kullanıcıları sekmesinde yalnızca tek bir Google Grubu adresi tanımlamaktır.",
          "Google Grupları seçeneğini işaretleyip `gootester-community@googlegroups.com` adresini eklediğinizde, kanal ülkelerini açıp Yayınlama Özeti üzerinden değişiklikleri onaya gönderdiğinizde imzalama anahtarlarınız ve konsol kontrolünüz %100 sizde kalır. Ayrıca Standard ve Premium paketlerde gerçek ARM64 cihazlarda koşulan otomatik ADB QA ölçümleri (RAM PSS, `gfxinfo` kare takılması, çökme/ANR) ayrı panelde tutulur ve asla insan testçi sayısına eklenmez."
        ],
        bullets: [
          "Kapalı Test -> Test Kullanıcıları sekmesinde Google Grupları'nı seçip `gootester-community@googlegroups.com` yazın.",
          "Doğrudan Kapalı Test kanalının Ülkeler/bölgeler sekmesinden 170+ ülkenin tamamını etkinleştirin.",
          "Yayınlama Özeti (Publishing overview) ekranında bekleyen tüm değişiklikleri incelemeye gönderin."
        ]
      },
      {
        heading: "3. Sürüm güncellemeleri (`.aab`) ve kanıta dayalı Üretim Erişimi başvurusu",
        paragraphs: [
          "14 günü doldurmak yalnızca başvuru formunu açar; Üretim Erişimi (Production Access) onayını verme veya reddetme yetkisi yalnızca Google Play'e aittir. İnceleme ekibi, iki hafta boyunca `versionCode 1` sürümünün hiç dokunulmadan bırakılıp bırakılmadığını ve gerçek hata düzeltmeleri yapılıp yapılmadığını dikkatle inceler.",
          "Test süresince katılımcı geri bildirimlerine dayanan 2 ila 3 ara `.aab` güncellemesi (`v1.0.0 → v1.0.1 → v1.0.2`) yayınlayın, Android Vitals çökme/ANR oranlarını sıfırda tutun ve 3 başvuru sorusunda her `versionCode` ile çözdüğünüz somut sorunları açıklayın."
        ],
        bullets: [
          "14 günlük pencere içinde açıklayıcı sürüm notlarıyla en az 2 yeni `.aab` güncellemesi çıkın.",
          "Giriş ekranı olan uygulamalarda Uygulama Erişimi bölümüne çalışan demo hesap bilgileri ekleyin.",
          "Üretim Erişimi formundaki 3 soruyu somut `versionCode` kayıtları ve kararlılık verileriyle yanıtlayın."
        ]
      }
    ],
    checklist: [
      "Kapalı Test `.aab` sürümü 'Seçilen test kullanıcıları tarafından kullanılabilir' yeşil durumundadır.",
      "Google Grupları'nda `gootester-community@googlegroups.com` kayıtlıdır ve kanalda tüm ülkeler açılmıştır.",
      "Yayınlama Özeti veya Yönetilen Yayınlama ekranında bekleyen onaylanmamış değişiklik yoktur.",
      "2–3 adet `versionCode` güncelleme planı hazır ve Android Vitals çökme/ANR sayısı sıfırdır."
    ],
    faqs: [
      {
        question: "GOOtester, Google Play Üretim Erişimi onayını %100 garanti eder mi?",
        answer:
          "Hayır. Uygulamayı değerlendirip Üretim Erişimi kararı verme yetkisi tek başına Google Play'e aittir. GOOtester gerçek insan testçi koordinasyonu, ayrı ADB QA raporu ve şeffaf başvuru kanıtları sunar; sahte garanti veya sahte yorum satmaz."
      },
      {
        question: "Fiziksel telefondaki otomatik ADB QA testleri 12 insan testçiye dahil edilir mi?",
        answer:
          "Kesinlikle hayır. Standard ($12) ve Premium ($20) paketlerdeki fiziksel ARM64 ADB QA taramaları tamamen ayrı bir Automated QA panelinde raporlanır ve insan testçi kotasına asla sayılmaz."
      },
      {
        question: "GOOtester paketimin 14 veya 21 günlük süresi ne zaman başlar?",
        answer:
          "Ödeme anında başlamaz. Hizmet sayacımız yalnızca Play Console Kapalı Test kanalınızdaki `gootester-community@googlegroups.com` kurulumu doğrulandıktan sonra çalışmaya başlar."
      }
    ]
  },
  {
    langCode: "tr",
    nativeLangName: "Türkçe",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/tr/guides/fix-item-not-found-404",
    title: "Google Play Kapalı Test HTTP 404 ve 'Öğe Bulunamadı' Hatası Çözümü",
    subtitle:
      "Web katılım bağlantısı (`play.google.com/apps/testing/<paket>`) HTTP 404 verdiğinde veya Play Store 'Öğe bulunamadı' gösterdiğinde uygulanacak kesin kontrol adımları.",
    metaTitle: "Google Play Kapalı Test 404 ve Öğe Bulunamadı Çözümü — GOOtester",
    metaDescription:
      "Google Play Kapalı Test opt-in URL HTTP 404 ve 'Öğe bulunamadı' (Item not found) hatalarını çözün: Yayınlama Özeti, ülke ayarları ve Google Grupları.",
    directAnswer:
      "Google Play Kapalı Test web bağlantısındaki HTTP 404 veya Play Store 'Öğe bulunamadı' hatası dört temel nedenden kaynaklanır: bağlantıyı gizli sekmede yetkisiz bir oturumla açmak, Yayınlama Özeti ekranında bekleyen değişiklikleri incelemeye göndermemek, kapalı test kanalında tüm ülkeleri açmamak veya ilk politika incelemesinin henüz tamamlanmamasıdır.",
    ctaPrimaryLabel: "Kanalı doğrula ve 14 günü başlat ($6–$20)",
    backToHubLabel: "Türkçe ana sayfasına dön (/tr)",
    sections: [
      {
        heading: "1. Google Play gizli sekmede neden bilerek HTTP 404 döndürür?",
        paragraphs: [
          "Pek çok geliştirici Play Console'dan kopyaladığı Web katılım bağlantısını (`https://play.google.com/apps/testing/com.example.app`) kontrol etmek için gizli sekmeye yapıştırır ve beyaz bir HTTP 404 hata sayfasıyla karşılaşır. Bu durum bir arıza değil güvenlik tasarımıdır: Google, yayınlanmamış paket adlarının dışarıdan taranmasını önlemek için yetkili Google Grubunda oturumu olmayan herkese HTTP 404 döndürür.",
          "Dolayısıyla oturumsuz testler her zaman 404 alır. Gerçek yapılandırma sorunu yalnızca `gootester-community@googlegroups.com` grubuna üye olan oturum açmış bir test kullanıcısı hala webde 404 gördüğünde veya Play Store uygulamasında 'Öğe bulunamadı' uyarısı aldığında mevcuttur."
        ],
        bullets: [
          "Kapalı Test katılım bağlantısını asla gizli sekmede veya oturumsuz araçlarla test etmeyin.",
          "Yönetici konsolu linkini değil `play.google.com/apps/testing/<paket>` biçimindeki web bağlantısını paylaşın.",
          "Android telefondaki Play Store hesabının, web opt-in onayını veren e-posta ile birebir aynı olduğunu doğrulayın."
        ]
      },
      {
        heading: "2. Yayınlama Özeti ve Yönetilen Yayınlama'da takılı kalan değişiklikler",
        paragraphs: [
          "Destek taleplerinin %70'inden fazlasında geliştirici Test Kullanıcıları sekmesine `gootester-community@googlegroups.com` adresini yazıp Kaydet'e basmış, ancak sol menüdeki Yayınlama Özeti (Publishing overview) sayfasına giderek Değişiklikleri incelemeye gönder (Send changes for review) butonuna tıklamamıştır. Bu onay gönderilmeden grup erişimi yayına alınmaz.",
          "Ayrıca Yönetilen Yayınlama (Managed publishing) açıksa, Google değişiklikleri onaylasa bile siz manuel olarak Değişiklikleri yayınla butonuna basana kadar bağlantı pasif kalır. Kapalı test süresince Yönetilen Yayınlama'yı kapatmanız önerilir."
        ],
        bullets: [
          "Sol menüden Yayınlama Özeti'ni açın ve bekleyen tüm değişiklikleri incelemeye gönderin.",
          "Yönetilen Yayınlama aktifse onaylanmış kuyruktaki değişiklikleri hemen yayınlayın.",
          "İlk `.aab` sürümünüzün 'İnceleniyor' durumundan 'Seçilen test kullanıcıları tarafından kullanılabilir' durumuna geçtiğini görün."
        ]
      },
      {
        heading: "3. Ülke/Bölge kısıtlaması kaynaklı 'Öğe bulunamadı' hatasını giderme",
        paragraphs: [
          "Test kullanıcısı web sayfasında 'Test kullanıcısı ol' düğmesine başarıyla tıkladığı halde Android telefonundaki Google Play Store uygulamasında 'Öğe bulunamadı' (Item not found) görüyorsa, sorun neredeyse kesinlikle Kapalı Test kanalının Ülkeler/bölgeler listesidir. Kapalı Test kanalları, Üretim kanalına sonradan eklenen ülkeleri otomatik devralmaz.",
          "Kapalı Test -> Kanalı yönet -> Ülkeler/bölgeler adımlarını izleyerek 170'ten fazla ülkenin tamamını ekleyin, kaydedin ve Yayınlama Özeti'nden gönderin. Uygulamanız ücretliyse test aşamasında geçici olarak ücretsiz yapmak bölgesel ödeme engellerini de kaldırır."
        ],
        bullets: [
          "Doğrudan aktif Kapalı Test kanalının içinden tüm ülke ve bölgeleri etkinleştirin.",
          "Opt-in sonrası önbellek takılması yaşanırsa telefondaki Google Play Store (`com.android.vending`) önbelleğini temizleyin.",
          "GOOtester hizmet sayacı yalnızca linkiniz hatasız doğrulandıktan sonra işlemeye başlar."
        ]
      }
    ],
    checklist: [
      "Test Kullanıcıları sekmesinde 'Google Grupları' seçili ve `gootester-community@googlegroups.com` hatasız girilmiş durumda.",
      "Kapalı Test kanalının kendi Ülkeler/bölgeler sekmesinde tüm ülkeler etkinleştirildi.",
      "Yayınlama Özeti sayfasında gönderilmeyi veya yayınlanmayı bekleyen değişiklik kalmadı.",
      "Test cihazındaki Play Store oturumu ile web opt-in yapılan Google hesabı aynı."
    ],
    faqs: [
      {
        question: "İlk Kapalı Test sürümünün Google tarafından onaylanıp linkin açılması ne kadar sürer?",
        answer:
          "Yeni bireysel geliştirici hesaplarındaki ilk uygulama incelemesi genellikle 24 saat ile 5 iş günü arasında tamamlanır. Sürüm onaylandığı anda opt-in bağlantısı grup üyelerine açılır."
      },
      {
        question: "Üretim kanalında tüm ülkeler açıkken Kapalı Test'te neden 'Öğe bulunamadı' hatası çıkıyor?",
        answer:
          "Çünkü her Kapalı Test kanalı kendi bağımsız ülke listesini tutar. Ülkeleri bizzat Kapalı Test -> Kanalı yönet -> Ülkeler/bölgeler içinden eklemeniz gerekir."
      },
      {
        question: "404 hatasını çözerken GOOtester paket süremden gün eksilir mi?",
        answer:
          "Hayır. GOOtester hizmet sayacı ödeme anında değil, `gootester-community@googlegroups.com` kurulumunuz ve bağlantınız doğrulandıktan sonra başlar."
      }
    ]
  },
  {
    langCode: "tr",
    nativeLangName: "Türkçe",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/tr/guides/production-access-rejected-fix",
    title: "Üretim Erişimi Reddedildi ('Daha Fazla Test Gerekiyor'): 2. Döngü Kurtarma Rehberi",
    subtitle:
      "Play Console'da 'Apply for production access: More testing required' reddinden sonra `applicationId` silmeden yüksek marjlı 2. döngü ve AAB güncellemeleriyle toparlanma planı.",
    metaTitle: "Üretim Erişimi Reddi Çözümü: Daha Fazla Test Gerekiyor — GOOtester",
    metaDescription:
      "Google Play 'Daha fazla test gerekiyor' (More testing required) Üretim Erişimi reddini çözün: applicationId koruyun, 15–25 testçiyle AAB güncellemeleri çıkın.",
    directAnswer:
      "Google Play Üretim Erişimi başvurunuz 'Daha fazla test gerekiyor' gerekçesiyle reddedildiyse mevcut uygulamanızı kesinlikle silmeyin ve `applicationId` değerini değiştirmeyin. Aynı paket üzerinde 15 ila 25 gerçek insan testçiyle 16–24 günlük ikinci bir döngü başlatın, geri bildirimlere dayalı 2–3 `.aab` güncellemesi yayınlayın ve her `versionCode` düzeltmesini formda belgeleyin.",
    ctaPrimaryLabel: "2. Döngü kurtarma paketini başlat ($12–$20)",
    backToHubLabel: "Türkçe ana sayfasına dön (/tr)",
    sections: [
      {
        heading: "1. Google Play neden 'Daha fazla test gerekiyor' reddi verir?",
        paragraphs: [
          "İki hafta bekledikten sonra `More testing required` yanıtı almak bağımsız geliştiriciler için moral bozucudur; üstelik Google kötüye kullanımı önlemek amacıyla hangi alt kriterden kaldığınızı e-postada açıkça yazmaz. Başvuru reddedildiğinde Play Console yeni bir 14 günlük kesintisiz Kapalı Test döngüsü şart koşar.",
          "İnceleme sürecinde dört sinyal birlikte değerlendirilir: 12 aktif katılımcı altına hiç düşmeyen opt-in istikrarı, karşılıklı 'test-for-test' gruplarındaki 10 saniyelik yüzeysel açılışlar yerine gerçek cihaz çeşitliliği, dönem içinde yayınlanan `versionCode` hata düzeltmeleri ve 3 başvuru sorusuna verilen teknik, kanıta dayalı yanıtlar."
        ],
        bullets: [
          "Android Vitals ve Lansman Öncesi Raporu'ndaki tüm çökme, ANR ve ekran taşması uyarılarını sıfırlayın.",
          "Uygulama Erişimi sayfasındaki test giriş bilgilerinin güncel ve çalışır olduğunu kontrol edin.",
          "Tek cümlelik kalıp cevaplar yerine sürüm numaralarına dayalı mühendislik kanıtları hazırlayın."
        ]
      },
      {
        heading: "2. Uygulamayı silip yeni `applicationId` açmak neden büyük hatadır?",
        paragraphs: [
          "Forumlarda sıkça görülen 'reddedilen `com.studyo.app` paketini silip `com.studyo.app2` olarak yeniden yükleyin' tavsiyesi son derece zararlıdır. Yeni paket açmak hem ilk inceleme için günler kaybettirir, hem Firebase SHA-1, Google Giriş OAuth ve uygulama içi satın alma ayarlarını bozar, hem de aynı ikili dosyayı farklı adlarla yüklemek konsol güvenlik filtrelerini tetikler.",
          "Mevcut `applicationId` üzerinde kalmak 2. döngüde size avantaj sağlar: 1. döngüden 2. döngüye uzanan `versionCode` geçmişi, inceleme görevlisine geri bildirimleri ciddiye alıp ürünü olgunlaştırdığınızı kanıtlar."
        ],
        bullets: [
          "Mevcut `applicationId` ve Kapalı Test kanalınızı bozmadan koruyun.",
          "2. döngü öncesinde uygulama içi Ayarlar menüsüne basit bir 'Hata Bildir / Geri Bildirim Gönder' alanı ekleyin.",
          "Kopma riskini sıfırlamak için 15 testçi / 16 gün ($12 Standard) veya 25 testçi / 24 gün ($20 Premium) seçin."
        ]
      },
      {
        heading: "3. Ara `.aab` güncellemeleri ve kanıt odaklı 2. başvuru dosyası",
        paragraphs: [
          "2. döngünün ilk gününden önce fiziksel ARM64 cihaz kararlılığını doğrulayın (GOOtester Standard ve Premium paketlerindeki RAM PSS ve `gfxinfo` ADB QA taramaları ayrı panelde tutulur, asla insan testçi sayısına katılmaz). Döngü boyunca testçilerin tespit ettiği arayüz, karanlık mod veya çevrimdışı hata durumlarını çözen 2 ila 3 yeni `.aab` sürümü yayınlayın.",
          "Yeniden Üretim Erişimi başvurusu yaparken her soruda hangi `versionCode` güncellemelerini çıktığınızı, hangi somut hataları giderdiğinizi ve Android Vitals'taki %0 çökme oranını açıkça yazın. Unutmayın: nihai onay kararı yalnızca Google Play'e aittir; '%100 onay garantisi' vaat edenlerden uzak durun."
        ],
        bullets: [
          "2. döngünün 5. ve 11. günleri civarında detaylı sürüm notlarıyla yeni `.aab` paketleri yükleyin.",
          "Başvuru formunun 2. sorusunda her kullanıcı geri bildirimini ilgili `versionCode` numarasıyla eşleştirin.",
          "Konsol şifresi paylaşmadan yalnızca `gootester-community@googlegroups.com` Google Grubu üzerinden ilerleyin."
        ]
      }
    ],
    checklist: [
      "Orijinal `applicationId` korundu, kopya uygulama kaydı açılmadı.",
      "Lansman Öncesi Raporu ve Android Vitals üzerindeki tüm hatalar giderildi.",
      "2. döngü 15–25 gerçek insan testçi ve tampon gün marjıyla yapılandırıldı.",
      "Üretim Erişimi formundaki 3 yanıt, yayınlanan 2–3 gerçek `.aab` sürüm geçmişiyle desteklendi."
    ],
    faqs: [
      {
        question: "'Daha fazla test gerekiyor' reddi almak Play Console hesabıma ceza puanı yazar mı?",
        answer:
          "Hayır. Uygulamanız içerik ve güvenlik politikalarını ihlal etmediği sürece bu karar bir politika ihtarı (strike) değil, yayın öncesi ek kalite doğrulama talebidir."
      },
      {
        question: "Reddedildikten sonra 2. döngüde kaç gün daha test yapmam gerekir?",
        answer:
          "Google Play başvuru düğmesini tekrar açmak için 14 ardışık gün daha kapalı test yapılmasını ister. Tampon gün içeren 16 günlük ($12 Standard) veya 24 günlük ($20 Premium) planlar güvenli marj sağlar."
      },
      {
        question: "Premium ($20) paket 2. başvuruda kesin onayı garanti ediyor mu?",
        answer:
          "Hiçbir dürüst platform onay garantisi veremez çünkü karar makamı yalnızca Google LLC'dir. Premium paket 25 gerçek testçi, 24 gün süre, çoklu sürüm takibi ve ayrı ADB QA verileriyle başvurunuzun teknik kanıt gücünü en üst düzeye çıkarır."
      }
    ]
  },

  // =========================================================================
  // 6. KOREAN (ko — 한국어)
  // =========================================================================
  {
    langCode: "ko",
    nativeLangName: "한국어",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/ko/guides/12-testers-14-days",
    title: "구글 플레이 비공개 테스트 12명 14일 완벽 가이드 (2026 엔지니어링 기준)",
    subtitle:
      "개인 개발자 계정의 비공개 테스트 트랙 설정부터 12명 이상 연속 14일 옵트인 유지, 반복 AAB 업데이트, 프로덕션 액세스 신청서 작성까지 단계별로 정리합니다.",
    metaTitle: "구글 플레이 비공개 테스트 12명 14일 완벽 가이드 (2026) — GOOtester",
    metaDescription:
      "구글 플레이 비공개 테스트 12명 14일 연속 옵트인 정책 완벽 가이드: Google 그룹스(gootester-community@googlegroups.com) 안전 연동, 반복 AAB 버전 업데이트, 프로덕션 액세스 신청서 작성 체크리스트를 확인하세요.",
    directAnswer:
      "2023년 11월 13일 이후 개설된 모든 Google Play 개인 개발자 계정은 출시하려는 신규 안드로이드 앱마다 비공개 테스트 트랙을 생성하고 최소 12명 이상의 실제 인간 테스터가 하루도 빠짐없이 14일 연속으로 웹 옵트인 참여 상태를 유지해야만 Play Console 대시보드의 프로덕션 액세스 신청 버튼 잠금이 해제됩니다.",
    ctaPrimaryLabel: "14일 캠페인 시작하기 ($6–$20)",
    backToHubLabel: "한국어 허브로 돌아가기 (/ko)",
    sections: [
      {
        heading: "1. Play Console의 연속 14일 옵트인 카운터 작동 원리",
        paragraphs: [
          "Google Play Console은 패키지 ID(`applicationId`)별로 매일 24시간 단위의 상태를 점검하여 비공개 테스트 진행률을 계산합니다. `.aab` 번들을 업로드하거나 테스터 이메일을 저장했다고 해서 즉시 1일 차가 시작되지 않으며, 최초 비공개 릴리스가 Google 정책 검토를 통과하고 최소 12명의 독립된 Google 계정이 웹 옵트인 링크에서 참여 동의를 완료해야 카운트가 올라갑니다.",
          "핵심은 누적 일수가 아닌 '연속성'입니다. 정확히 12명만 맞춘 상태에서 11일 차에 단 1명이라도 그룹을 탈퇴하거나 옵트인을 해제해 11명으로 떨어지면 연속 기록이 깨질 수 있습니다. 따라서 15명·16일($12 Standard)이나 25명·24일($20 Premium)처럼 이탈 방어 여유분을 두는 설계가 훨씬 안전합니다."
        ],
        bullets: [
          "내부 테스트(Internal Testing) 및 공개 테스트 트랙은 12명·14일 프로덕션 잠금 해제 조건에 합산되지 않습니다.",
          "개인 개발자 계정에 등록하는 모든 신규 `applicationId`는 각각 별도의 14일 비공개 테스트를 거쳐야 합니다.",
          "GOOtester의 서비스 시계는 결제 시점이 아니라 `gootester-community@googlegroups.com` 그룹 연동 검증 직후부터 작동합니다."
        ]
      },
      {
        heading: "2. 비밀번호·권한 공유 없는 Google 그룹스(`gootester-community@googlegroups.com`) 안전 연동",
        paragraphs: [
          "Play Console의 '사용자 및 권한' 메뉴에 외부 대행사를 초대하거나 로그인 정보를 넘기는 행위는 연관 계정 정지(Associated Account Ban)라는 치명적 위험을 초래합니다. 가장 안전한 표준 아키텍처는 비공개 테스트 트랙의 테스터 탭에 단일 Google 그룹스 이메일만 연결하는 방식입니다.",
          "Google 그룹스 라디오 버튼을 선택해 `gootester-community@googlegroups.com`을 입력하고, 트랙 내 모든 국가/지역을 활성화한 뒤 게시 개요(Publishing overview)에서 검토 요청을 보내면 업로드 키스토어와 콘솔 권한은 100% 개발자에게 남습니다. 또한 Standard·Premium 플랜의 실제 ARM64 단말기 ADB QA(RAM PSS, `gfxinfo` 프레임 드롭, 크래시/ANR 점검)는 별도 패널로 분리 기록되며 인간 테스터 정원에 절대 합산되지 않습니다."
        ],
        bullets: [
          "비공개 테스트 -> 테스터 탭에서 'Google 그룹스'를 선택하고 `gootester-community@googlegroups.com`을 정확히 입력합니다.",
          "비공개 테스트 트랙 자체의 '국가/지역' 탭에서 170개 이상의 전체 국가를 추가합니다.",
          "좌측 '게시 개요' 메뉴에 대기 중인 변경사항이 없도록 모두 검토 전송합니다."
        ]
      },
      {
        heading: "3. 반복 `.aab` 배포 이력 구축과 프로덕션 액세스 설문 작성",
        paragraphs: [
          "14일 연속 요건을 채우면 신청 폼이 열리지만, 프로덕션 액세스 승인 여부를 최종 판단하는 주체는 오직 Google Play뿐입니다. 심사팀은 2주 내내 `versionCode 1`만 방치했는지, 아니면 실제 테스터 피드백을 수렴해 버그를 수정했는지 릴리스 로그를 확인합니다.",
          "테스트 기간 동안 UI 잘림, 다크모드 가독성, 예외 처리 등을 개선한 `.aab` 업데이트(`v1.0.0 → v1.0.1 → v1.0.2`)를 2~3회 배포하고 Android Vitals 비정상 종료율을 0%로 유지한 뒤, 3가지 필수 설문 항목에 구체적인 `versionCode` 변경 내역을 작성하세요."
        ],
        bullets: [
          "14일 윈도우 중 최소 2회 이상 명확한 출시 노트를 포함한 `.aab` 업데이트를 배포합니다.",
          "로그인 화면이 있는 앱은 '앱 액세스 권한' 메뉴에 심사관용 테스트 계정 정보를 정확히 등록합니다.",
          "프로덕션 액세스 설문 답변에 실제 수정한 `versionCode` 번호와 해결된 이슈를 구체적으로 명시합니다."
        ]
      }
    ],
    checklist: [
      "비공개 테스트 `.aab` 릴리스 상태가 '선택한 테스터에게 제공됨' 녹색 배지로 표시됩니다.",
      "Google 그룹스에 `gootester-community@googlegroups.com`이 저장되었고 비공개 트랙에 전체 국가가 열려 있습니다.",
      "게시 개요(Publishing overview) 및 관리형 게시에 보류 중인 변경사항이 없습니다.",
      "2~3회 `versionCode` 업데이트 일정이 수립되었으며 Android Vitals 크래시/ANR이 0건입니다."
    ],
    faqs: [
      {
        question: "GOOtester를 사용하면 구글 플레이 프로덕션 액세스 승인이 보장되나요?",
        answer:
          "보장되지 않습니다. 앱 품질과 테스트 충실도를 심사해 프로덕션 액세스를 승인할지 결정하는 권한은 오직 Google Play에만 있습니다. GOOtester는 실제 인간 테스터 참여, 분리된 ADB QA 진단, 투명한 증빙 정리를 지원합니다."
      },
      {
        question: "실제 스마트폰에서 도는 자동화 ADB QA도 12명 테스터 인원에 포함되나요?",
        answer:
          "절대 포함되지 않습니다. Standard($12)·Premium($20)의 물리 ARM64 기기 ADB QA 데이터는 별도 Automated QA 영역에서만 관리되며 12~25명 인간 테스터 수와 완전히 분리됩니다."
      },
      {
        question: "결제 직후부터 바로 14일 서비스 기간이 차감되나요?",
        answer:
          "아닙니다. Play Console의 비공개 테스트 트랙에 `gootester-community@googlegroups.com` 설정과 옵트인 URL 활성화가 확인된 시점부터 서비스 시계가 시작됩니다."
      }
    ]
  },
  {
    langCode: "ko",
    nativeLangName: "한국어",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/ko/guides/fix-item-not-found-404",
    title: "구글 플레이 비공개 테스트 링크 HTTP 404 및 '항목을 찾을 수 없음' 해결 방법",
    subtitle:
      "웹 옵트인 URL(`play.google.com/apps/testing/<패키지>`) 접속 시 404 오류가 뜨거나 Play 스토어 앱에서 '항목을 찾을 수 없음'이 표시될 때의 정확한 원인 진단.",
    metaTitle: "구글 플레이 비공개 테스트 404 & 항목을 찾을 수 없음 해결 — GOOtester",
    metaDescription:
      "구글 플레이 비공개 테스트 웹 옵트인 링크 HTTP 404 오류와 안드로이드 Play 스토어 '항목을 찾을 수 없음' 증상을 게시 개요(Publishing overview), 국가 설정, Google 그룹스로 완벽 해결하세요.",
    directAnswer:
      "구글 플레이 비공개 테스트 링크에서 나타나는 HTTP 404 또는 Play 스토어 '항목을 찾을 수 없음' 오류는 크롬 시크릿 모드 비로그인 접속, 좌측 게시 개요(Publishing overview) 미전송 변경사항 보류, 비공개 트랙 자체의 국가 및 지역 미설정, 또는 첫 버전 정책 심사 대기라는 네 가지 핵심 원인에서 발생합니다.",
    ctaPrimaryLabel: "트랙 검증 후 14일 시작하기 ($6–$20)",
    backToHubLabel: "한국어 허브로 돌아가기 (/ko)",
    sections: [
      {
        heading: "1. 시크릿 창에서 비공개 테스트 URL을 열면 왜 항상 HTTP 404가 뜰까요?",
        paragraphs: [
          "Play Console에서 복사한 웹 참여 링크(`https://play.google.com/apps/testing/com.example.app`)가 잘 작동하는지 확인하려고 크롬 시크릿 창에 붙여넣었다가 `요청한 URL을 이 서버에서 찾을 수 없습니다(404)` 화면을 보고 당황하는 경우가 많습니다. 이는 링크 파손이 아니라 미출시 패키지명 노출을 막기 위한 Google의 의도된 보안 동작입니다.",
          "인증되지 않은 브라우저나 허용된 Google 그룹 외부 계정에는 무조건 HTTP 404가 반환됩니다. 진짜 설정 오류는 `gootester-community@googlegroups.com` 그룹에 속한 Google 계정으로 로그인했는데도 404가 뜨거나, 웹 동의 후 스마트폰 Play 스토어에서 '항목을 찾을 수 없음'이 나타날 때입니다."
        ],
        bullets: [
          "시크릿 모드나 비로그인 상태에서 옵트인 링크 정상 여부를 판단하지 마세요.",
          "Play Console 관리자 URL이 아닌 `play.google.com/apps/testing/<패키지명>` 형식인지 확인하세요.",
          "웹에서 참여 동의를 누른 Google 계정과 안드로이드 폰 Play 스토어 활성 계정이 동일한지 확인하세요."
        ]
      },
      {
        heading: "2. 게시 개요(Publishing overview) 미전송 및 관리형 게시 보류 해제",
        paragraphs: [
          "기술 지원 사례의 70% 이상은 테스터 탭에 `gootester-community@googlegroups.com`을 입력하고 '변경사항 저장'만 누른 채, 왼쪽 메뉴의 '게시 개요(Publishing overview)'로 이동해 '검토를 위해 변경사항 전송' 버튼을 누르지 않아 발생합니다. 검토 전송 전까지는 그룹 권한이 실제 Play 서버에 반영되지 않습니다.",
          "또한 '관리형 게시(Managed publishing)'가 켜져 있으면 Google 심사가 끝난 뒤에도 개발자가 직접 '변경사항 게시'를 누르기 전까지 옵트인 페이지가 열리지 않습니다. 비공개 테스트 중에는 관리형 게시를 끄거나 승인 대기열을 즉시 게시하세요."
        ],
        bullets: [
          "Play Console 좌측 '게시 개요'에서 대기 중인 변경사항을 모두 검토 전송합니다.",
          "관리형 게시(Managed publishing)가 승인된 업데이트를 붙잡고 있지 않은지 확인합니다.",
          "릴리스 탭에서 첫 `.aab` 상태가 '검토 중'을 지나 '선택한 테스터에게 제공됨'으로 바뀌었는지 확인합니다."
        ]
      },
      {
        heading: "3. 국가/지역 누락으로 인한 Play 스토어 '항목을 찾을 수 없음' 해결",
        paragraphs: [
          "웹에서는 '테스터 되기' 버튼이 정상 클릭되는데 스마트폰 Google Play 스토어 앱으로 넘어가면 '항목을 찾을 수 없음(Item not found)'이 뜨는 경우, 거의 예외 없이 비공개 테스트 트랙의 국가/지역 제한 때문입니다. 비공개 트랙은 프로덕션 트랙에 나중에 추가한 국가 목록을 자동으로 상속받지 않습니다.",
          "비공개 테스트 -> 트랙 관리 -> 국가/지역 탭으로 들어가 대한민국뿐만 아니라 170여 개 전체 국가를 모두 추가하고 저장한 뒤 게시 개요에서 반영하세요. 유료 앱이라면 테스트 기간 동안 일시적으로 무료 전환하거나 프로모션 코드를 준비해야 해외 결제 장벽을 피할 수 있습니다."
        ],
        bullets: [
          "비공개 테스트 트랙 내부의 '국가/지역' 설정에서 전체 국가를 활성화합니다.",
          "옵트인 직후에도 스토어 오류가 남으면 단말기의 Google Play 스토어(`com.android.vending`) 캐시를 삭제합니다.",
          "GOOtester 서비스 시계는 트랙 설정과 링크 검증이 모두 끝난 뒤에야 시작되므로 일수 손실이 없습니다."
        ]
      }
    ],
    checklist: [
      "테스터 탭에서 'Google 그룹스'가 선택되어 있고 `gootester-community@googlegroups.com` 오타가 없습니다.",
      "비공개 테스트 트랙 자체의 '국가/지역' 탭에 170개 이상 전체 국가가 추가되었습니다.",
      "게시 개요(Publishing overview)에 검토 미전송 또는 수동 게시 대기 항목이 없습니다.",
      "웹 옵트인 계정과 안드로이드 스마트폰 Play 스토어 로그인 계정이 정확히 일치합니다."
    ],
    faqs: [
      {
        question: "신규 앱의 첫 비공개 테스트 심사 및 옵트인 링크 활성화까지 얼마나 걸리나요?",
        answer:
          "개인 개발자 계정의 첫 비공개 릴리스 정책 검토는 통상 24시간에서 최대 5영업일 정도 소요됩니다. 검토가 승인되면 그룹 소속 테스터에게 즉시 링크가 열립니다."
      },
      {
        question: "프로덕션 트랙에 전 세계 국가를 열었는데 왜 비공개 테스터에게 '항목을 찾을 수 없음'이 뜨나요?",
        answer:
          "비공개 테스트 트랙은 프로덕션과 별도의 독립된 국가/지역 설정을 사용합니다. 반드시 비공개 테스트 -> 트랙 관리 -> 국가/지역에서 국가를 추가해야 합니다."
      },
      {
        question: "404 오류를 수정하는 동안 GOOtester 이용 일수가 줄어드나요?",
        answer:
          "줄어들지 않습니다. GOOtester 서비스 기간은 결제 시점이 아니라 `gootester-community@googlegroups.com` 그룹 및 트랙 설정 검증 완료 후부터 계산됩니다."
      }
    ]
  },
  {
    langCode: "ko",
    nativeLangName: "한국어",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/ko/guides/production-access-rejected-fix",
    title: "구글 플레이 프로덕션 액세스 승인 거절('테스트가 더 필요함') 2차 주기 복구 가이드",
    subtitle:
      "'Apply for production access: More testing required' 거절 후 기존 `applicationId`를 유지하며 여유 인원과 반복 AAB 업데이트로 재신청을 준비하는 실전 전략.",
    metaTitle: "프로덕션 액세스 승인 거절(테스트가 더 필요함) 해결 가이드 — GOOtester",
    metaDescription:
      "구글 플레이 프로덕션 액세스 승인 거절(More testing required) 해결 가이드: 기존 패키지 ID 유지, 15~25명 여유 테스터 2차 주기 운영, 반복 AAB 업데이트 및 재신청 설문 작성법을 안내합니다.",
    directAnswer:
      "구글 플레이에서 '테스트가 더 필요함(More testing required)' 사유로 프로덕션 액세스 승인이 거절되었다면 절대 앱을 삭제하거나 기존 `applicationId`를 변경하지 마세요. 동일 패키지에서 15~25명의 실제 인간 테스터로 16~24일간 2차 주기를 진행하고, 피드백 기반 `.aab` 업데이트를 2~3회 배포한 뒤 `versionCode`별 개선 내역을 재신청서에 구체적으로 기술해야 합니다.",
    ctaPrimaryLabel: "2차 주기 복구 플랜 시작 ($12–$20)",
    backToHubLabel: "한국어 허브로 돌아가기 (/ko)",
    sections: [
      {
        heading: "1. '테스트가 더 필요함(More testing required)' 거절이 발생하는 핵심 원인",
        paragraphs: [
          "2주간의 테스트를 마친 뒤 프로덕션 액세스 거절 메일을 받으면 구체적인 탈락 사유가 적혀 있지 않아 막막해지기 쉽습니다. Google은 어뷰징 방지를 위해 세부 채점 기준을 비공개로 유지하며, 거절 시 Play Console에서 추가 14일 연속 비공개 테스트 주기를 다시 수행하도록 요구합니다.",
          "실무 분석 결과 주요 거절 원인은 네 가지로 압축됩니다: 14일 내내 `versionCode 1` 하나만 유지해 피드백 반영 흔적이 없는 경우, 품앗이 교환 앱 참가자들의 조기 삭제로 활성 인원이 흔들리거나 실행 시간이 극히 짧은 경우, 출시 전 보고서(Pre-launch report)에 크래시가 방치된 경우, 그리고 3가지 신청 질문에 한두 줄짜리 추상적인 답변만 제출한 경우입니다."
        ],
        bullets: [
          "Android Vitals와 출시 전 보고서에서 크래시, ANR, Android 15/16 화면 겹침 경고를 전수 해결합니다.",
          "'앱 액세스 권한'에 제출한 데모 로그인 계정이 만료되거나 2단계 인증에 막히지 않았는지 점검합니다.",
          "'지인들이 테스트했고 이상 없음' 같은 모호한 문장 대신 버전별 엔지니어링 수정 기록을 준비합니다."
        ]
      },
      {
        heading: "2. 앱을 삭제하고 새 `applicationId`로 재등록하면 안 되는 이유",
        paragraphs: [
          "커뮤니티 일각에서 거절당한 `com.studio.app`을 버리고 `com.studio.app2`로 새로 올리라는 잘못된 팁이 공유되곤 합니다. 그러나 패키지를 새로 파면 초기 심사 대기 시간을 또 허비할 뿐 아니라 Firebase SHA-1, 카카오/구글 OAuth, 인앱 결제 연동이 모두 깨지며, 동일 바이너리의 반복 재업로드는 Play Console 악용 탐지 신호를 자극할 수 있습니다.",
          "오히려 기존 `applicationId`를 그대로 유지하면 1차 주기부터 2차 주기까지 이어지는 일관된 `versionCode` 누적 히스토리가 형성되어, 심사관에게 피드백을 진지하게 수용해 품질을 끌어올렸다는 강력한 근거가 됩니다."
        ],
        bullets: [
          "기존 `applicationId`와 비공개 테스트 트랙을 삭제하지 말고 그대로 유지합니다.",
          "2차 주기 시작 전 앱 설정 화면 안에 간편한 '버그 제보 / 피드백 보내기' 버튼을 추가합니다.",
          "중도 이탈 위험을 차단하기 위해 15명·16일($12 Standard) 또는 25명·24일($20 Premium) 구성을 권장합니다."
        ]
      },
      {
        heading: "3. 2차 주기 `.aab` 업데이트 배포 및 근거 중심 재신청 설문 작성",
        paragraphs: [
          "2차 주기 개시 전에 물리 ARM64 스마트폰 환경에서 메모리와 렌더링 안정성을 먼저 점검하세요(GOOtester Standard·Premium의 RAM PSS 및 `gfxinfo` ADB QA 진단은 별도 패널로 엄격히 분리되며 인간 테스터 수에 절대 합산되지 않습니다). 이후 테스트 기간 중 실제 피드백을 반영해 최소 2~3회 신규 `.aab` 빌드를 롤아웃합니다.",
          "재신청 폼이 열리면 각 `versionCode`에서 수정한 UI 결함, 예외 처리, 성능 개선 사항과 Android Vitals 무결점 지표를 구체적으로 서술하세요. 단, 프로덕션 액세스 최종 승인 권한은 오직 Google Play에만 있으므로 '100% 승인 보장'을 내세우는 업체는 반드시 피해야 합니다."
        ],
        bullets: [
          "2차 주기 5일 차·11일 차 전후로 상세 출시 노트가 포함된 `.aab` 업데이트를 배포합니다.",
          "프로덕션 설문 2번 문항에 테스터 피드백 항목과 이를 해결한 `versionCode` 번호를 1:1로 매칭해 기재합니다.",
          "Play Console 권한 위임 없이 오직 `gootester-community@googlegroups.com` 그룹 연동만으로 계정 보안을 지킵니다."
        ]
      }
    ],
    checklist: [
      "기존 `applicationId`를 그대로 유지하고 중복 패키지 생성을 하지 않았습니다.",
      "출시 전 보고서(Pre-launch report) 및 Android Vitals의 크래시·ANR 이슈를 모두 해결했습니다.",
      "15~25명 실제 인간 테스터 및 버퍼 일수가 포함된 여유 마진으로 2차 주기를 운영합니다.",
      "2~3회의 실제 `.aab` 버전 업데이트 내역을 바탕으로 프로덕션 3대 설문 답변을 작성했습니다."
    ],
    faqs: [
      {
        question: "'테스트가 더 필요함' 거절을 받으면 개발자 계정에 페널티나 정지 불이익이 생기나요?",
        answer:
          "아닙니다. 앱이 악성코드나 정책 위반 콘텐츠를 포함하지 않는 한, 이는 공개 출시 전 추가 품질 검증 요청일 뿐 계정 정책 위반 스트라이크가 아닙니다."
      },
      {
        question: "승인 거절 후 재신청하려면 며칠 동안 다시 테스트해야 하나요?",
        answer:
          "Play Console에서 신청 버튼이 다시 활성화되려면 일반적으로 14일 연속 비공개 테스트 주기를 한 번 더 완료해야 합니다. 버퍼가 포함된 16일($12) 또는 24일($20) 운영이 안정적입니다."
      },
      {
        question: "Premium($20) 플랜을 쓰면 2차 심사 통과가 무조건 보장되나요?",
        answer:
          "어떠한 정직한 플랫폼도 승인을 보장할 수 없으며 최종 결정권은 오직 Google LLC에 있습니다. Premium 플랜은 25명 실제 테스터, 24일 운영, 다중 버전 피드백 계보, 별도 ADB QA 데이터로 재신청 근거의 완성도를 극대화합니다."
      }
    ]
  },

  // =========================================================================
  // 7. JAPANESE (ja — 日本語)
  // =========================================================================
  {
    langCode: "ja",
    nativeLangName: "日本語",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/ja/guides/12-testers-14-days",
    title: "Google Play クローズドテスト 12人 14日間 完全攻略ガイド（2026年版）",
    subtitle:
      "個人デベロッパーアカウント必須のクローズドテスト設定、12人以上の連続14日間オプトイン維持、反復的なAAB更新、製品版アクセス申請までの実務手順。",
    metaTitle: "Google Play クローズドテスト 12人 14日間 完全ガイド — GOOtester",
    metaDescription:
      "Google Play クローズドテスト 12人 14日間の連続オプトイン要件を徹底解説。Googleグループ（gootester-community@googlegroups.com）連携、反復的なAAB更新、Android Vitals確認、製品版アクセス申請の実践手順を網羅します。",
    directAnswer:
      "2023年11月13日以降に開設されたGoogle Play個人デベロッパーアカウントでは、新規Androidアプリ（`applicationId`）ごとにクローズドテストトラックで最低12人の実在テスターが連続14日間途切れずオプトイン状態を維持しなければ製品版アクセス申請ボタンが解放されません。期間中に2〜3回の `.aab` 更新を配信して審査証跡を整えます。",
    ctaPrimaryLabel: "14日間キャンペーンを開始 ($6–$20)",
    backToHubLabel: "日本語トップへ戻る (/ja)",
    sections: [
      {
        heading: "1. Play Consoleにおける「連続14日間オプトイン」判定の仕組み",
        paragraphs: [
          "Google Play Consoleはパッケージ名（`applicationId`）単位で24時間ごとのスナップショットを評価し、クローズドテストの進捗を計測します。`.aab` をアップロードした時点やメールアドレスを保存した時点ではカウントは始まらず、初回クローズド版がGoogleのポリシー審査を通過し、かつ12以上の異なるGoogleアカウントがWebオプトインURLで参加同意を完了して初めて進行します。",
          "判定基準は累計日数ではなく「途切れない連続日数」です。ちょうど12人ギリギリで運用していると、10日目に1人がグループを抜けたりオプトインを解除しただけで11人に割り込み、連続記録がリセットされる恐れがあります。15人・16日間（$12 Standard）や25人・24日間（$20 Premium）の安全マージンを設ける設計が有効です。"
        ],
        bullets: [
          "内部テスト（Internal Testing）やオープンテストは12人・14日間の製品版解放条件に一切カウントされません。",
          "個人アカウントで公開するすべての新規 `applicationId` ごとに独立した14日間サイクルが必要です。",
          "GOOtesterのサービス時計は決済時ではなく、`gootester-community@googlegroups.com` 設定確認後にのみ開始されます。"
        ]
      },
      {
        heading: "2. 権限譲渡ゼロ・Googleグループ（`gootester-community@googlegroups.com`）による安全な連携",
        paragraphs: [
          "Play Consoleの「ユーザーと権限」に外部業者を招待したりログイン情報を共有する行為は、関連アカウント停止（Associated Account Ban）の重大なリスクを招きます。正規の安全な構成は、クローズドテストトラックの「テスター」タブに単一のGoogleグループアドレスだけを紐付ける方法です。",
          "Googleグループを選択して `gootester-community@googlegroups.com` を登録し、トラック内のすべての国・地域を有効化したうえで「公開の概要」から審査へ送信すれば、署名鍵も管理権限も100%開発者自身の手元に残ります。また、Standard・Premiumプランの実機ARM64 ADB QA計測（RAM PSS、`gfxinfo` フレーム落ち、クラッシュ/ANR検証）は専用パネルに厳格分離され、人間テスター枠には決して加算されません。"
        ],
        bullets: [
          "クローズドテスト -> テスタータブで「Googleグループ」を選び、`gootester-community@googlegroups.com` を正確に入力します。",
          "クローズドテストトラック自体の「国 / 地域」タブで170以上のすべての国を有効化します。",
          "左メニュー「公開の概要（Publishing overview）」で未送信の変更をすべて審査へ送信します。"
        ]
      },
      {
        heading: "3. 反復的な `.aab` 更新履歴と製品版アクセス申請フォームの作り方",
        paragraphs: [
          "連続14日間を達成すると申請フォームが開きますが、製品版アクセスを承認するか却下するかを決定するのはGoogle Playのみです。審査担当者は2週間にわたり `versionCode 1` を放置しただけなのか、それともテスターの指摘を受けて実際に改修を重ねたのかを確認します。",
          "期間中にUI崩れやダークモード視認性、通信エラー処理などを改善する2〜3回の `.aab` アップデート（`v1.0.0 → v1.0.1 → v1.0.2`）を配信し、Android Vitalsのクラッシュ・ANR率をゼロに保ったうえで、申請フォームの3つの質問に具体的な `versionCode` と修正内容を記載してください。"
        ],
        bullets: [
          "14日間の中で明確なリリースノートを添えて2回以上の `.aab` 更新を配信します。",
          "ログインが必要なアプリは「アプリのアクセス権限」に有効な審査用デモアカウントを登録します。",
          "製品版アクセス申請の回答欄には抽象表現を避け、各 `versionCode` の具体的な改修実績を明記します。"
        ]
      }
    ],
    checklist: [
      "クローズドテストの `.aab` リリースが緑色の「選択したテスターに公開中」ステータスになっている。",
      "Googleグループに `gootester-community@googlegroups.com` が保存され、クローズドトラックで全地域が有効化されている。",
      "「公開の概要」および「管理対象の公開」に未送信・保留中の変更が残っていない。",
      "2〜3回の `versionCode` 更新計画があり、Android Vitalsのクラッシュ/ANRが0件に保たれている。"
    ],
    faqs: [
      {
        question: "GOOtesterを利用すれば製品版アクセスの承認は保証されますか？",
        answer:
          "保証されません。アプリの品質やテスト内容を評価し製品版アクセスの可否を決定する権限はGoogle Playのみが持ちます。GOOtesterは実在テスターの運用調整、分離されたADB QA診断、透明な証跡整理を提供します。"
      },
      {
        question: "実機スマートフォンでの自動ADB QAテストも12人のテスター数に含まれますか？",
        answer:
          "一切含まれません。Standard（$12）・Premium（$20）の実機ARM64 ADB QA計測は別枠のAutomated QAパネルで管理され、人間テスター枠（12〜25人）とは完全に分離されています。"
      },
      {
        question: "決済した瞬間から14日間のサービス期間が減り始めますか？",
        answer:
          "いいえ。Play Console上の `gootester-community@googlegroups.com` 設定とオプトインURLの有効性が確認された時点からサービス時計がスタートします。"
      }
    ]
  },
  {
    langCode: "ja",
    nativeLangName: "日本語",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/ja/guides/fix-item-not-found-404",
    title: "Google Play クローズドテストURLのHTTP 404・「アイテムが見つかりません」解決法",
    subtitle:
      "WebオプトインURL（`play.google.com/apps/testing/<パッケージ>`）が404になる現象や、Playストアで「アイテムが見つかりません」と出る原因を特定・解消します。",
    metaTitle: "クローズドテスト 404・アイテムが見つかりません解決法 — GOOtester",
    metaDescription:
      "Google Play クローズドテストのWebオプトインURLで発生するHTTP 404エラーやPlayストアの「アイテムが見つかりません（Item not found）」を、公開の概要・国と地域・Googleグループ設定から迅速に解決します。",
    directAnswer:
      "Google PlayクローズドテストURLのHTTP 404やPlayストアの「アイテムが見つかりません」エラーは、シークレットウィンドウ等での未認証アクセス、「公開の概要」での変更未送信・管理対象の公開による保留、クローズドトラック自体の国・地域未設定、または初回 `.aab` 審査待ちという4つの原因を確認することで解消できます。",
    ctaPrimaryLabel: "トラック検証して14日間を開始 ($6–$20)",
    backToHubLabel: "日本語トップへ戻る (/ja)",
    sections: [
      {
        heading: "1. シークレットモードでオプトインURLを開くと必ずHTTP 404になる理由",
        paragraphs: [
          "Play ConsoleからコピーしたWeb参加リンク（`https://play.google.com/apps/testing/com.example.app`）を動作確認のためシークレットウィンドウで開き、`リクエストされた URL はこのサーバーで見つかりませんでした（404）` と表示されて驚く開発者は非常に多いです。これはリンク切れではなく、未公開パッケージ名の推測を防ぐGoogle Playのセキュリティ仕様です。",
          "許可されたGoogleグループに属するアカウントでログインしていないブラウザには常にHTTP 404が返されます。実際の設定不備を疑うべきなのは、`gootester-community@googlegroups.com` 参加済みのアカウントでログインしても404が出る場合、または同意後にPlayストアアプリで「アイテムが見つかりません」と表示される場合です。"
        ],
        bullets: [
          "シークレットウィンドウや未認証のHTTPチェッカーでオプトインURLの死活判定を行わないでください。",
          "管理画面URLではなく `play.google.com/apps/testing/<パッケージ名>` 形式であることを確認してください。",
          "Webで参加同意したGoogleアカウントとAndroid端末のPlayストアのアクティブアカウントを一致させてください。"
        ]
      },
      {
        heading: "2. 「公開の概要」の審査未送信と「管理対象の公開」による保留を解消する",
        paragraphs: [
          "サポート事例の7割以上は、テスタータブに `gootester-community@googlegroups.com` を入力して「変更を保存」を押したあと、左メニューの「公開の概要（Publishing overview）」で「変更を審査に送信」を押していないことが原因です。審査へ送信されるまで、Googleグループの変更は本番配信基盤へ反映されません。",
          "さらに「管理対象の公開（Managed publishing）」が有効になっていると、Googleの審査承認後も手動で「変更を公開」を押すまでURLが有効化されません。クローズドテスト期間中は管理対象の公開をオフにするか、承認済みキューを即時公開してください。"
        ],
        bullets: [
          "左メニュー「公開の概要」を開き、未送信の変更バッチをすべて審査へ送信します。",
          "「管理対象の公開」が承認済み変更を保留していないか確認し、保留中なら即時公開します。",
          "初回の `.aab` リリースが「審査中」から「選択したテスターに公開中」へ遷移したことを確認します。"
        ]
      },
      {
        heading: "3. 国・地域の未設定によるPlayストア「アイテムが見つかりません」の修正",
        paragraphs: [
          "Webブラウザでは「テスターになる」ボタンを押せたのに、スマートフォンのGoogle Playストアアプリに遷移すると「アイテムが見つかりません（Item not found）」と出る場合、原因の大半はクローズドテストトラックの国・地域設定です。クローズドトラックは製品版トラックに後から追加した国設定を自動継承しません。",
          "クローズドテスト -> トラックを管理 -> 国 / 地域 へ進み、日本だけでなく利用可能な170以上のすべての国を追加して保存し、「公開の概要」から反映させてください。また有料アプリの場合はテスト期間中のみ無料に設定することで地域決済エラーを回避できます。"
        ],
        bullets: [
          "稼働中のクローズドテストトラック内の「国 / 地域」で全世界の国々を有効化します。",
          "オプトイン直後にストア表示が更新されない場合は、端末のGoogle Playストア（`com.android.vending`）キャッシュを削除します。",
          "GOOtesterのサービス日数はリンク検証完了後に初めてカウントされるため安心です。"
        ]
      }
    ],
    checklist: [
      "テスタータブで「Googleグループ」が選択され、`gootester-community@googlegroups.com` が正確に登録されている。",
      "クローズドテストトラック自体の「国 / 地域」タブに170以上のすべての国が追加されている。",
      "「公開の概要」に未送信の変更や「管理対象の公開」による公開待ちが残っていない。",
      "Webオプトインを行ったアカウントとスマホ側Playストアの選択中アカウントが一致している。"
    ],
    faqs: [
      {
        question: "新規アプリの初回クローズドテスト審査が完了してURLが開くまで何日かかりますか？",
        answer:
          "個人アカウントの初回ポリシー審査は通常24時間〜5営業日ほどかかります。ステータスが「選択したテスターに公開中」に変わるとグループメンバーからアクセス可能になります。"
      },
      {
        question: "製品版トラックで全世界を追加済みなのに、なぜクローズドテストで地域エラーが出るのですか？",
        answer:
          "クローズドテストトラックは製品版とは独立した国・地域リストを持つためです。クローズドテスト -> トラックを管理 -> 国 / 地域 から直接追加する必要があります。"
      },
      {
        question: "404エラーを直している間にGOOtesterの利用日数は消費されますか？",
        answer:
          "消費されません。GOOtesterのサービス時計は `gootester-community@googlegroups.com` とオプトインURLの正常稼働が確認された後にのみ開始されます。"
      }
    ]
  },
  {
    langCode: "ja",
    nativeLangName: "日本語",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/ja/guides/production-access-rejected-fix",
    title: "Google Play 製品版アクセス申請 却下対策（「さらにテストが必要」からの第2サイクル復旧）",
    subtitle:
      "「Apply for production access: More testing required」で却下された後、`applicationId` を維持したまま安全マージンとAAB改修履歴で再申請を通す実務手順。",
    metaTitle: "製品版アクセス申請 却下対策（さらにテストが必要） — GOOtester",
    metaDescription:
      "Google Play「さらにテストが必要（More testing required）」による製品版アクセス申請 却下対策ガイド。既存のapplicationIdを維持し、15〜25人の安全マージンと複数回のAAB改修履歴で第2サイクルを突破する手順。",
    directAnswer:
      "製品版アクセス申請が「さらにテストが必要」で却下された場合、アプリ削除や `applicationId` の変更は行わないでください。同一パッケージで15〜25人の実在テスターによる16〜24日間の第2サイクルを実施し、フィードバックに基づく `.aab` 更新を2〜3回配信して各 `versionCode` の改善内容を再申請書に明記します。",
    ctaPrimaryLabel: "第2サイクル復旧プランを開始 ($12–$20)",
    backToHubLabel: "日本語トップへ戻る (/ja)",
    sections: [
      {
        heading: "1. なぜ「さらにテストが必要（More testing required）」で却下されるのか",
        paragraphs: [
          "2週間のクローズドテストを終えた後に `More testing required` の通知を受け取ると、Googleからのメールには悪用対策として具体的な不合格箇所が書かれていないため多くの開発者が戸惑います。却下されるとPlay Console上で再度14日間連続のクローズドテストサイクルを完了するまで申請ボタンがロックされます。",
          "審査では主に4つの要素が総合評価されます：12人以上を一度も割り込まないオプトイン継続性、相互テスト交換アプリにありがちな数秒起動・途中削除ではない実質的な利用実績、期間中の `.aab`（`versionCode`）改修リリース有無、そして3つの申請質問に対する具体的な技術回答です。"
        ],
        bullets: [
          "Android Vitalsとリリース前レポートを確認し、クラッシュ・ANR・画面端の重なりを完全に解消します。",
          "「アプリのアクセス権限」に登録した審査用テスト認証情報が期限切れや2段階認証ロックになっていないか確認します。",
          "「知人にテストしてもらい問題なかった」といった抽象的な1行回答をやめ、具体的な改修記録を用意します。"
        ]
      },
      {
        heading: "2. アプリを削除して別 `applicationId` で作り直してはいけない理由",
        paragraphs: [
          "掲示板などで「却下されたら `com.studio.app` を捨てて `com.studio.app2` として新規登録し直すべき」という誤った助言が見られますが危険です。新規パッケージにすると初回審査で再び数日を失い、Firebase SHA-1やOAuth、課金設定がすべて壊れるうえ、同一バイナリの別名再投稿はPlay Consoleの不正検知シグナルを刺激します。",
          "元の `applicationId` を維持すれば、第1サイクルから第2サイクルへ続く一貫した `versionCode` の改善履歴が蓄積され、審査担当者に対してフィードバックを真摯に反映し品質を高めた明確な証拠になります。"
        ],
        bullets: [
          "現在の `applicationId` とクローズドテストトラックを削除せずそのまま継続します。",
          "第2サイクル開始前にアプリ内設定画面へ簡易的な「不具合報告・フィードバック送信」導線を追加します。",
          "離脱による再中断を防ぐため、15人・16日間（$12 Standard）または25人・24日間（$20 Premium）を選択します。"
        ]
      },
      {
        heading: "3. 第2サイクルでの `.aab` 更新配信と根拠ある再申請回答の作成",
        paragraphs: [
          "第2サイクル初日の前に、まず実機ARM64端末での安定性を検証します（GOOtesterのStandard・PremiumにおけるRAM PSSや `gfxinfo` ADB QA診断は別パネルで厳格に分離され、人間テスター数には一切算入されません）。そのうえで期間中に2〜3回の新 `.aab` ビルドをロールアウトし、UI改善やオフライン例外処理などの修正を積み上げます。",
          "再申請フォームでは、配信した各 `versionCode` 番号、テスターから報告され解決した具体的な不具合、Android Vitalsでのクラッシュ0%実績を明記してください。なお、最終承認の可否はGoogle Playのみが決定するため、「100%承認保証」を謳う業者は避けてください。"
        ],
        bullets: [
          "第2サイクルの5日目・11日目付近で詳細なリリースノート付きの `.aab` 更新を公開します。",
          "申請フォーム第2問で、収集したフィードバックと対応する修正 `versionCode` を具体的に紐付けて記述します。",
          "管理権限を渡さず `gootester-community@googlegroups.com` グループ連携のみでアカウントの独立性を守ります。"
        ]
      }
    ],
    checklist: [
      "既存の `applicationId` を維持し、別名パッケージの重複作成を行っていない。",
      "リリース前レポートおよびAndroid Vitalsのクラッシュ・ANR・警告をすべて修正した。",
      "15〜25人の実在テスターとバッファ日数を含む体制で第2サイクルを運用している。",
      "2〜3回の実際の `.aab` 更新ログに基づき、製品版アクセス申請の3問を具体的に記述した。"
    ],
    faqs: [
      {
        question: "「さらにテストが必要」で却下されるとアカウントにペナルティ（違反歴）がつきますか？",
        answer:
          "いいえ。マルウェアやコンテンツ規約違反でない限り、公開前の追加品質検証を求められている状態であり、アカウント停止につながるポリシー違反ストライクではありません。"
      },
      {
        question: "却下後の第2サイクルでは何日間クローズドテストをやり直す必要がありますか？",
        answer:
          "Play Consoleで再申請ボタンが有効になるまで、通常もう1回14日間連続のクローズドテストが必要です。バッファ付きの16日間（$12）または24日間（$20）運用が安全です。"
      },
      {
        question: "Premium（$20）プランなら第2サイクルでの承認が確実に保証されますか？",
        answer:
          "承認権限はGoogle LLCのみにあるため、いかなる正当なサービスも承認保証はできません。Premiumプランは25人の実在テスター・24日間運用・複数バージョン改善履歴・別枠ADB QAにより、再申請の技術的根拠を最大限に強化します。"
      }
    ]
  },

  // =========================================================================
  // 8. GERMAN (de — Deutsch)
  // =========================================================================
  {
    langCode: "de",
    nativeLangName: "Deutsch",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/de/guides/12-testers-14-days",
    title: "Google Play geschlossener Test: 12 Tester für 14 Tage – Leitfaden 2026",
    subtitle:
      "Technischer Praxisleitfaden für persönliche Entwicklerkonten: Geschlossenen Track aufsetzen, 12+ echte Tester unterbrechungsfrei halten, AAB-Updates ausrollen und Produktionszugang beantragen.",
    metaTitle: "Google Play 12 Tester 14 Tage Leitfaden (2026) — GOOtester",
    metaDescription:
      "Kompletter Leitfaden für den Google Play geschlossenen Test mit 12 Testern über 14 Tage: Google Groups, Opt-in-Kontinuität, AAB-Updates & Produktionszugang.",
    directAnswer:
      "Jedes nach dem 13. November 2023 registrierte persönliche Google-Play-Entwicklerkonto muss für jede neue Android-App einen geschlossenen Test-Track mit mindestens 12 aktiv per Web-Opt-in angemeldeten menschlichen Testern ohne jede Unterbrechung über 14 aufeinanderfolgende Tage durchführen, bevor die Schaltfläche für den Antrag auf Produktionszugang freigeschaltet wird.",
    ctaPrimaryLabel: "14-Tage-Kampagne starten ($6–$20)",
    backToHubLabel: "Zurück zur deutschen Übersicht (/de)",
    sections: [
      {
        heading: "1. Wie der 14-Tage-Kontinuitätszähler in der Play Console arbeitet",
        paragraphs: [
          "Die Google Play Console prüft den Fortschritt jedes Pakets (`applicationId`) in täglichen 24-Stunden-Intervallen. Der offizielle Zähler läuft weder beim Hochladen des `.aab`-Bundles noch beim Speichern von E-Mail-Listen los; erst wenn das initiale Release die Richtlinienprüfung besteht und mindestens 12 eindeutige Google-Konten die Einladung über den Web-Opt-in-Link annehmen, zählt der erste Tag.",
          "Entscheidend ist die lückenlose Serie: Wer exakt mit 12 Freiwilligen ohne Reserve plant, riskiert bei einem einzigen Ausstieg an Tag 11 einen Rückfall auf 11 Tester und damit den Abbruch der Kette. Sicherheitsmargen wie 15 Tester über 16 Tage ($12 Standard) oder 25 Tester über 24 Tage ($20 Premium) fangen natürliche Schwankungen zuverlässig ab."
        ],
        bullets: [
          "Interner Test (Internal Testing) und Offener Test zählen nicht für die 12-Tester-/14-Tage-Freischaltung.",
          "Jede neue `applicationId` unter einem persönlichen Konto benötigt ihren eigenen 14-tägigen Testzyklus.",
          "Die GOOtester-Serviceuhr startet erst nach verifizierter Einrichtung der Google Group `gootester-community@googlegroups.com`."
        ]
      },
      {
        heading: "2. Kontosicherheit durch Google Groups ohne Passwort- oder Admin-Freigabe",
        paragraphs: [
          "Externe Dienstleister unter ‚Nutzer und Berechtigungen‘ in die Play Console einzuladen, gefährdet Ihr Entwicklerkonto massiv durch verknüpfte Kontosperrungen (Associated Account Bans). Die saubere Architektur bindet stattdessen lediglich eine einzige Google Group im Tab ‚Tester‘ Ihres geschlossenen Tracks ein.",
          "Wählen Sie ‚Google Groups‘, tragen Sie `gootester-community@googlegroups.com` ein, schalten Sie alle Länder/Regionen auf dem geschlossenen Track frei und reichen Sie die Änderungen über die Veröffentlichungsübersicht ein. Ihre Upload-Keys bleiben zu 100 % unter Ihrer Kontrolle, während automatisierte ADB-QA-Messungen auf echten ARM64-Geräten (RAM PSS, `gfxinfo` Jank, Crash/ANR) strikt getrennt geführt und niemals als menschliche Tester gezählt werden."
        ],
        bullets: [
          "Aktivieren Sie im geschlossenen Track unter ‚Tester‘ die Option Google Groups mit `gootester-community@googlegroups.com`.",
          "Schalten Sie alle 170+ Länder/Regionen direkt in den Einstellungen des geschlossenen Tracks frei.",
          "Prüfen Sie die Veröffentlichungsübersicht (Publishing overview) auf ungesendete Prüfungsentwürfe."
        ]
      },
      {
        heading: "3. Iterative `.aab`-Releases und überzeugender Antrag auf Produktionszugang",
        paragraphs: [
          "Nach 14 Tagen wird das Antragsformular freigeschaltet, doch allein Google Play entscheidet über die Genehmigung des Produktionszugangs. Prüfer achten darauf, ob während des geschlossenen Tests echte Produktpflege stattfand oder ob `versionCode 1` vierzehn Tage lang unverändert liegen blieb.",
          "Veröffentlichen Sie im Testzeitraum 2 bis 3 fehlerbehebende `.aab`-Updates (`v1.0.0 → v1.0.1 → v1.0.2`) auf Basis konkreter Tester-Rückmeldungen, halten Sie Android Vitals frei von Abstürzen und belegen Sie jede Verbesserung anhand exakter `versionCode`-Nummern in den drei Pflichtfragen."
        ],
        bullets: [
          "Rollen Sie mindestens 2 `.aab`-Bugfix-Releases mit aussagekräftigen Versionshinweisen aus.",
          "Hinterlegen Sie unter ‚App-Zugriff‘ gültige Demo-Zugangsdaten, falls Ihre App einen Login verlangt.",
          "Nennen Sie im Produktionsantrag konkrete `versionCode`-Stände und behobene UI-/Logikfehler."
        ]
      }
    ],
    checklist: [
      "Das `.aab`-Release im geschlossenen Track trägt den Status ‚Für ausgewählte Tester verfügbar‘.",
      "Die Google Group `gootester-community@googlegroups.com` ist gespeichert und alle Länder sind im Track aktiviert.",
      "In der Veröffentlichungsübersicht und Verwalteten Veröffentlichung hängen keine Änderungen fest.",
      "Ein Fahrplan für 2–3 `versionCode`-Updates steht und Android Vitals meldet 0 Abstürze/ANRs."
    ],
    faqs: [
      {
        question: "Garantiert GOOtester die Freigabe des Google-Play-Produktionszugangs?",
        answer:
          "Nein. Ausschließlich Google Play bewertet Ihre App und entscheidet über den Produktionszugang. GOOtester liefert reale menschliche Testkoordination, strikt getrennte ADB-QA-Daten und transparente Nachweise ohne falsche Garantien oder gekaufte Rezensionen."
      },
      {
        question: "Werden automatisierte ADB-QA-Tests auf physischen Smartphones als Tester mitgezählt?",
        answer:
          "Niemals. Die ARM64-Echtgerät-ADB-QA in den Tarifen Standard ($12) und Premium ($20) wird in einem separaten Automated-QA-Bereich ausgewiesen und zählt nie zum Kontingent der 12–25 menschlichen Tester."
      },
      {
        question: "Wann beginnt die 14- bzw. 21-tägige Laufzeit meines GOOtester-Pakets?",
        answer:
          "Nicht beim Bezahlvorgang. Unsere Serviceuhr startet erst, nachdem die `gootester-community@googlegroups.com`-Konfiguration und Ihr Opt-in-Link erfolgreich verifiziert wurden."
      }
    ]
  },
  {
    langCode: "de",
    nativeLangName: "Deutsch",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/de/guides/fix-item-not-found-404",
    title: "Google Play Geschlossener Test: HTTP 404 & ‚Element nicht gefunden‘ beheben",
    subtitle:
      "Ursachenanalyse und schnelle Lösung, wenn `play.google.com/apps/testing/<paket>` im Browser HTTP 404 liefert oder der Play Store ‚Element nicht gefunden‘ meldet.",
    metaTitle: "Google Play Test-URL 404 & Element nicht gefunden lösen — GOOtester",
    metaDescription:
      "Beheben Sie HTTP 404 auf der Opt-in-URL und ‚Element nicht gefunden‘ (Item not found) im Google Play geschlossenen Test: Veröffentlichungsübersicht & Länder.",
    directAnswer:
      "Ein HTTP-404-Fehler auf dem Web-Opt-in-Link oder die Meldung ‚Element nicht gefunden‘ im Google Play Store entsteht beim geschlossenen Test fast immer durch vier Ursachen: Aufruf im Inkognito-Modus ohne berechtigtes Gruppenkonto, ungesendete Änderungen in der Veröffentlichungsübersicht, fehlende Länderfreigaben im geschlossenen Track oder eine noch laufende Erstprüfung.",
    ctaPrimaryLabel: "Track prüfen & 14 Tage starten ($6–$20)",
    backToHubLabel: "Zurück zur deutschen Übersicht (/de)",
    sections: [
      {
        heading: "1. Warum Google Play im Inkognito-Fenster absichtlich HTTP 404 ausliefert",
        paragraphs: [
          "Viele Entwickler kopieren den frisch erzeugten Web-Opt-in-Link (`https://play.google.com/apps/testing/com.example.app`) aus der Play Console, öffnen ihn testweise im Inkognito-Tab und erschrecken über eine weiße HTTP-404-Fehlerseite. Das ist kein Defekt, sondern ein Sicherheitsmechanismus: Google verbirgt unveröffentlichte Paketnamen hinter HTTP 404 vor allen Browsern ohne angemeldetes Mitgliedskonto der freigegebenen Google Group.",
          "Unauthentifizierte Aufrufe liefern daher immer 404. Ein echter Konfigurationsfehler liegt erst vor, wenn ein eingeloggtes Mitglied von `gootester-community@googlegroups.com` weiterhin 404 sieht oder nach dem Web-Opt-in in der Android-Play-Store-App ‚Element nicht gefunden‘ erhält."
        ],
        bullets: [
          "Prüfen Sie geschlossene Opt-in-Links niemals im Inkognito-Modus oder mit unauthentifizierten Skripten.",
          "Verwenden Sie exakt das Format `play.google.com/apps/testing/<paket>` statt interner Play-Console-URLs.",
          "Stellen Sie sicher, dass im Play Store auf dem Smartphone dasselbe Google-Konto aktiv ist wie beim Web-Opt-in."
        ]
      },
      {
        heading: "2. Blockierte Änderungen in der Veröffentlichungsübersicht & Verwalteten Veröffentlichung",
        paragraphs: [
          "In über 70 % aller Supportfälle wurde `gootester-community@googlegroups.com` zwar unter ‚Tester‘ gespeichert, aber im linken Menü ‚Veröffentlichungsübersicht‘ (Publishing overview) wurde vergessen, auf ‚Änderungen zur Überprüfung senden‘ zu klicken. Solange dieser Entwurf dort wartet, bleibt die Google Group auf den Play-Servern inaktiv.",
          "Prüfen Sie zusätzlich, ob ‚Verwaltete Veröffentlichung‘ (Managed publishing) eingeschaltet ist: Selbst bereits von Google genehmigte Änderungen gehen dann erst live, wenn Sie manuell auf ‚Änderungen veröffentlichen‘ klicken."
        ],
        bullets: [
          "Öffnen Sie die Veröffentlichungsübersicht und senden Sie alle offenen Änderungen zur Prüfung.",
          "Deaktivieren Sie während des geschlossenen Tests die Verwaltete Veröffentlichung oder geben Sie die Warteschlange frei.",
          "Kontrollieren Sie, ob Ihr erstes `.aab`-Release den Status ‚Für ausgewählte Tester verfügbar‘ erreicht hat."
        ]
      },
      {
        heading: "3. ‚Element nicht gefunden‘ im Play Store durch Länder-/Regionssperren lösen",
        paragraphs: [
          "Klappt der Klick auf ‚Tester werden‘ im Webbrowser problemlos, doch die Google Play Store App auf dem Telefon zeigt ‚Element nicht gefunden‘ (Item not found), fehlen nahezu immer Länderfreigaben im geschlossenen Track. Geschlossene Test-Tracks übernehmen nachträglich in der Produktion ergänzte Länder nicht automatisch.",
          "Navigieren Sie zu Geschlossener Test -> Track verwalten -> Länder / Regionen, fügen Sie sämtliche 170+ verfügbaren Länder hinzu, speichern Sie und senden Sie das Update über die Veröffentlichungsübersicht ab. Bei kostenpflichtigen Apps empfiehlt es sich, die App für den Testzeitraum vorübergehend kostenlos zu stellen."
        ],
        bullets: [
          "Aktivieren Sie alle Länder und Regionen explizit innerhalb des aktiven geschlossenen Test-Tracks.",
          "Leeren Sie bei hartnäckigem Store-Cache nach dem Opt-in den Cache der Google Play Store App (`com.android.vending`).",
          "Die GOOtester-Laufzeit beginnt erst nach bestandener Link- und Gruppenprüfung."
        ]
      }
    ],
    checklist: [
      "Unter ‚Tester‘ ist ‚Google Groups‘ ausgewählt und `gootester-community@googlegroups.com` fehlerfrei hinterlegt.",
      "Alle 170+ Länder/Regionen sind direkt im geschlossenen Test-Track freigeschaltet.",
      "In der Veröffentlichungsübersicht warten weder ungesendete noch zurückgehaltene Änderungen.",
      "Web-Opt-in-Browser und Play-Store-App auf dem Testgerät nutzen exakt dasselbe Google-Konto."
    ],
    faqs: [
      {
        question: "Wie lange dauert die erste Google-Prüfung eines neuen geschlossenen Test-Tracks?",
        answer:
          "Bei neuen Apps auf persönlichen Konten benötigt die erstmalige Richtlinienprüfung meist 24 Stunden bis 5 Werktage. Danach wird die Opt-in-URL für Gruppenmitglieder aktiv."
      },
      {
        question: "Warum sehen internationale Tester ‚Element nicht gefunden‘, obwohl Produktion weltweit offen ist?",
        answer:
          "Jeder geschlossene Track verwaltet eine eigene Ländertabelle unabhängig von der Produktion. Sie müssen alle Länder direkt unter Geschlossener Test -> Track verwalten -> Länder / Regionen hinzufügen."
      },
      {
        question: "Verliere ich bezahlte GOOtester-Tage, während mein Link noch 404 zeigt?",
        answer:
          "Nein. Die GOOtester-Serviceuhr läuft erst an, sobald Ihre `gootester-community@googlegroups.com`-Konfiguration verifiziert und der Track erreichbar ist."
      }
    ]
  },
  {
    langCode: "de",
    nativeLangName: "Deutsch",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/de/guides/production-access-rejected-fix",
    title: "Produktionszugang abgelehnt (‚Weitere Tests erforderlich‘): Zyklus-2-Rettungsplan",
    subtitle:
      "Strukturierter Sanierungsplan nach ‚Apply for production access: More testing required‘ – ohne Löschen Ihrer `applicationId`, mit Ausfallpuffer und dokumentierten AAB-Updates.",
    metaTitle: "Produktionszugang abgelehnt lösen (Weitere Tests nötig) — GOOtester",
    metaDescription:
      "Google Play Produktionszugang abgelehnt (‚Weitere Tests erforderlich‘)? So meistern Sie Zyklus 2 mit gleicher applicationId, 15–25 Testern und AAB-Updates.",
    directAnswer:
      "Wurde Ihr Produktionszugang mit ‚Weitere Tests erforderlich‘ abgelehnt, löschen Sie weder die App noch Ihre `applicationId`. Absolvieren Sie auf demselben Paket einen zweiten Zyklus mit 15–25 echten Testern über 16–24 Tage, veröffentlichen Sie 2–3 feedbackbasierte `.aab`-Updates und belegen Sie jeden `versionCode` im Neuantrag.",
    ctaPrimaryLabel: "Zyklus-2-Rettungspaket starten ($12–$20)",
    backToHubLabel: "Zurück zur deutschen Übersicht (/de)",
    sections: [
      {
        heading: "1. Was hinter der Ablehnung ‚Weitere Tests erforderlich‘ wirklich steckt",
        paragraphs: [
          "Die Meldung `More testing required` nach zwei Wochen Wartezeit trifft Solo-Entwickler hart – zumal Google in der Ablehnungs-E-Mail bewusst keine Einzelkriterien nennt, um Manipulationen zu verhindern. Nach der Ablehnung verlangt die Play Console einen weiteren zusammenhängenden 14-Tage-Testlauf, bevor der Antragsbutton erneut freigegeben wird.",
          "Intern prüfen Reviewer vier Signale gemeinsam: durchgehende Stabilität von mindestens 12 aktiven Opt-ins ohne Einbrüche, echte Gerätenutzung statt oberflächlicher Test-for-Test-Tauschbörsen, sichtbare Produktiteration über neue `versionCode`-Releases sowie präzise, faktenbasierte Antworten auf die drei Antragsfragen."
        ],
        bullets: [
          "Beseitigen Sie sämtliche Abstürze, ANRs und Layout-Warnungen in Android Vitals und im Pre-Launch-Bericht.",
          "Prüfen Sie, ob die hinterlegten Demo-Logins unter ‚App-Zugriff‘ weiterhin ohne 2FA-Sperre funktionieren.",
          "Ersetzen Sie pauschale Ein-Satz-Antworten durch nachvollziehbare Engineering-Changelogs."
        ]
      },
      {
        heading: "2. Warum das Löschen der App und eine neue `applicationId` schaden",
        paragraphs: [
          "In Foren kursiert oft der gefährliche Rat, `com.studio.app` nach einer Ablehnung aufzugeben und dieselbe App als `com.studio.app2` neu hochzuladen. Das kostet nicht nur erneut Tage in der Erstprüfung und zerstört Firebase-SHA-1-Keys, OAuth-Clients sowie In-App-Käufe – wiederholte Uploads identischer Binaries wecken zudem Missbrauchsfilter in der Play Console.",
          "Das Beibehalten Ihrer bestehenden `applicationId` stärkt Ihren zweiten Antrag erheblich: Die fortlaufende Versionskette von Zyklus 1 bis Zyklus 2 beweist dem Prüfer ernsthafte Fehlerbehebung und Reife."
        ],
        bullets: [
          "Behalten Sie Ihre ursprüngliche `applicationId` und den bestehenden geschlossenen Track bei.",
          "Ergänzen Sie vor Zyklus 2 einen einfachen In-App-Button ‚Feedback senden / Fehler melden‘ im Einstellungsmenü.",
          "Wählen Sie 15 Tester / 16 Tage ($12 Standard) oder 25 Tester / 24 Tage ($20 Premium) als Ausfallreserve."
        ]
      },
      {
        heading: "3. Zyklus 2 mit `.aab`-Bugfixes und belastbaren Antragsantworten durchführen",
        paragraphs: [
          "Prüfen Sie vor Tag 1 die Stabilität auf echter ARM64-Hardware (in GOOtester Standard & Premium laufen RAM-PSS- und `gfxinfo`-ADB-Checks strikt getrennt und zählen niemals als menschliche Tester). Veröffentlichen Sie anschließend während Zyklus 2 mindestens 2 bis 3 neue `.aab`-Versionen, die gemeldete UX- oder Stabilitätsprobleme lösen.",
          "Verweisen Sie beim erneuten Produktionsantrag exakt auf die ausgerollten `versionCode`-Nummern, die behobenen Punkte und 0 % Absturzrate in Android Vitals. Beachten Sie: Allein Google Play entscheidet über die Freigabe – meiden Sie unseriöse ‚100-%-Garantie‘-Versprechen."
        ],
        bullets: [
          "Rollen Sie um Tag 5 und Tag 11 neue `.aab`-Releases mit klaren technischen Release Notes aus.",
          "Ordnen Sie in Antragsfrage 2 jedes umgesetzte Tester-Feedback dem jeweiligen `versionCode` zu.",
          "Wahren Sie volle Kontosicherheit durch alleinige Einbindung der Gruppe `gootester-community@googlegroups.com`."
        ]
      }
    ],
    checklist: [
      "Bestehende `applicationId` wurde unverändert weitergeführt (keine Duplikat-App angelegt).",
      "Alle Warnungen im Pre-Launch-Bericht und in Android Vitals wurden vor Zyklus 2 behoben.",
      "Zyklus 2 läuft mit 15–25 echten menschlichen Testern inklusive Puffertagen.",
      "Die drei Antragsantworten dokumentieren konkret 2–3 veröffentlichte `.aab`-Bugfix-Versionen."
    ],
    faqs: [
      {
        question: "Führt ‚Weitere Tests erforderlich‘ zu einer Verwarnung (Policy Strike) für mein Konto?",
        answer:
          "Nein. Solange Ihre App keine Inhalts- oder Sicherheitsrichtlinien verletzt, handelt es sich um eine reine Qualitätsanforderung vor der Veröffentlichung und nicht um einen Kontoverstoß."
      },
      {
        question: "Wie lange dauert Zyklus 2 nach einem abgelehnten Produktionszugang?",
        answer:
          "Die Play Console setzt erneut 14 aufeinanderfolgende geschlossene Testtage voraus, bevor der Antrag wieder möglich ist. Mit 16 Tagen ($12 Standard) oder 24 Tagen ($20 Premium) sichern Sie Puffer ein."
      },
      {
        question: "Garantiert das Premium-Paket ($20) die Genehmigung im zweiten Anlauf?",
        answer:
          "Kein seriöser Anbieter kann eine Genehmigung garantieren, da allein Google LLC entscheidet. Premium bietet mit 25 echten Testern, 24 Tagen Laufzeit, Multi-Release-Historie und separater ADB-QA die bestmögliche Faktenbasis."
      }
    ]
  },

  // =========================================================================
  // 9. FRENCH (fr — Français)
  // =========================================================================
  {
    langCode: "fr",
    nativeLangName: "Français",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/fr/guides/12-testers-14-days",
    title: "Guide Complet Test Fermé Google Play : 12 Testeurs pendant 14 Jours (2026)",
    subtitle:
      "Architecture technique pour configurer votre canal de test fermé, maintenir 12+ vrais testeurs humains sans coupure, livrer des correctifs AAB et demander l'accès à la production.",
    metaTitle: "Guide Test Fermé Google Play 12 Testeurs 14 Jours — GOOtester",
    metaDescription:
      "Guide complet du test fermé Google Play 12 testeurs pendant 14 jours consécutifs : Google Groups, continuité opt-in, mises à jour AAB et accès production.",
    directAnswer:
      "Tout compte développeur personnel Google Play créé après le 13 novembre 2023 doit maintenir au moins 12 testeurs humains inscrits en continu via opt-in sur un canal de test fermé pendant 14 jours consécutifs pour chaque application avant de débloquer la demande d'accès à la production.",
    ctaPrimaryLabel: "Lancer la campagne 14 jours ($6–$20)",
    backToHubLabel: "Retour à l'accueil Français (/fr)",
    sections: [
      {
        heading: "1. Fonctionnement du compteur de 14 jours consécutifs dans la Play Console",
        paragraphs: [
          "La Google Play Console évalue la conformité de chaque package (`applicationId`) par tranches consécutives de 24 heures. Le compteur officiel ne démarre ni à l'envoi du fichier `.aab` ni à l'enregistrement d'une liste d'adresses ; il ne s'enclenche qu'après approbation initiale de la release par Google et acceptation du lien Web d'opt-in par au moins 12 comptes Google distincts.",
          "Puisque Google mesure une continuité ininterrompue et non un cumul de journées, rester exactement à 12 volontaires sans filet est périlleux : un seul départ au 10e jour fait tomber l'effectif à 11 et interrompt la série. Choisir une marge de 15 testeurs sur 16 jours ($12 Standard) ou 25 testeurs sur 24 jours ($20 Premium) neutralise ce risque d'attrition."
        ],
        bullets: [
          "Les canaux de Test interne (Internal Testing) et de Test ouvert ne comptent jamais pour débloquer la production.",
          "Chaque nouvel `applicationId` publié sur un compte personnel exige son propre cycle complet de 14 jours.",
          "L'horloge de service GOOtester ne démarre qu'après vérification du Google Group `gootester-community@googlegroups.com`."
        ]
      },
      {
        heading: "2. Délégation zéro-identifiant via Google Groups sans risque pour le compte",
        paragraphs: [
          "Inviter un prestataire inconnu dans « Utilisateurs et autorisations » de votre Play Console expose directement votre compte aux bannissements par association (Associated Account Ban). L'approche d'ingénierie sûre consiste à rattacher un seul Google Group dans l'onglet Testeurs de votre canal de test fermé.",
          "Sélectionnez Google Groups, saisissez `gootester-community@googlegroups.com`, ouvrez tous les pays/régions du canal fermé et soumettez les modifications dans l'Aperçu de la publication : vos clés `.jks` et votre console restent 100 % isolées. Par ailleurs, la QA matérielle automatisée via ADB sur téléphones ARM64 physiques (RAM PSS, saccades `gfxinfo`, crash/ANR en Standard et Premium) est enregistrée séparément et n'est jamais comptée comme testeur humain."
        ],
        bullets: [
          "Activez l'option Google Groups dans Test fermé -> Testeurs avec l'adresse exacte `gootester-community@googlegroups.com`.",
          "Ouvrez les 170+ pays et régions directement dans la configuration du canal de test fermé.",
          "Vérifiez l'Aperçu de la publication (Publishing overview) pour envoyer tout lot en attente d'examen."
        ]
      },
      {
        heading: "3. Itérations `.aab` et préparation du dossier d'accès à la production",
        paragraphs: [
          "Franchir le cap des 14 jours déverrouille le formulaire, mais seul Google Play évalue l'application et décide d'accorder ou non l'accès à la production. Les examinateurs vérifient si vous avez réellement corrigé des anomalies durant le test ou laissé le `versionCode 1` figé pendant deux semaines.",
          "Déployez 2 à 3 mises à jour `.aab` incrémentales (`v1.0.0 → v1.0.1 → v1.0.2`) corrigeant les retours d'interface ou de stabilité, maintenez zéro crash/ANR dans Android Vitals et mentionnez précisément chaque `versionCode` dans les trois réponses du questionnaire final."
        ],
        bullets: [
          "Publiez au moins 2 versions `.aab` correctives accompagnées de notes de version explicites.",
          "Fournissez des identifiants de démonstration valides dans « Accès à l'application » si un login est requis.",
          "Citez les numéros exacts de `versionCode` et les bogues résolus lors de la demande d'accès à la production."
        ]
      }
    ],
    checklist: [
      "La release `.aab` du canal fermé affiche le statut vert « Disponible pour les testeurs sélectionnés ».",
      "Le Google Group `gootester-community@googlegroups.com` est enregistré et tous les pays sont activés sur le canal.",
      "Aucune modification ne reste bloquée dans l'Aperçu de la publication ou la Publication gérée.",
      "Un calendrier de 2 à 3 mises à jour `versionCode` est prêt avec 0 crash/ANR dans Android Vitals."
    ],
    faqs: [
      {
        question: "GOOtester garantit-il à 100 % l'obtention de l'accès à la production Google Play ?",
        answer:
          "Non. Seul Google Play détient le pouvoir d'examiner votre application et d'approuver l'accès à la production. GOOtester fournit une coordination humaine réelle, une télémétrie ADB séparée et un dossier de preuves transparent, sans fausses garanties ni faux avis."
      },
      {
        question: "Les tests automatisés ADB QA sur vrais téléphones comptent-ils dans les 12 testeurs ?",
        answer:
          "Jamais. Les audits ADB QA sur appareils ARM64 physiques inclus dans Standard ($12) et Premium ($20) sont strictement isolés dans un panneau dédié et ne s'ajoutent jamais aux 12–25 testeurs humains."
      },
      {
        question: "Quand démarre le décompte des 14 ou 21 jours de mon forfait GOOtester ?",
        answer:
          "Jamais à l'instant du paiement. Notre horloge démarre uniquement lorsque la configuration `gootester-community@googlegroups.com` et la disponibilité du lien d'opt-in sont confirmées."
      }
    ]
  },
  {
    langCode: "fr",
    nativeLangName: "Français",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/fr/guides/fix-item-not-found-404",
    title: "Corriger l'Erreur HTTP 404 et « Élément introuvable » sur le Lien de Test Fermé Google Play",
    subtitle:
      "Diagnostic précis lorsque l'URL `play.google.com/apps/testing/<package>` renvoie HTTP 404 sur le web ou que le Play Store affiche « Élément introuvable ».",
    metaTitle: "Corriger Erreur 404 & Élément Introuvable Test Fermé — GOOtester",
    metaDescription:
      "Résolvez l'erreur HTTP 404 sur le lien d'opt-in et « Élément introuvable » (Item not found) en test fermé Google Play : Aperçu de publication et pays.",
    directAnswer:
      "L'erreur HTTP 404 ou « Élément introuvable » sur un lien de test fermé Google Play provient de quatre causes principales : ouverture en navigation privée sans compte autorisé, modifications non envoyées dans l'Aperçu de la publication, pays absents sur le canal fermé ou examen initial encore en cours.",
    ctaPrimaryLabel: "Vérifier le canal & lancer 14 jours ($6–$20)",
    backToHubLabel: "Retour à l'accueil Français (/fr)",
    sections: [
      {
        heading: "1. Pourquoi Google Play renvoie volontairement HTTP 404 en navigation privée",
        paragraphs: [
          "De nombreux développeurs copient leur lien Web d'opt-in (`https://play.google.com/apps/testing/com.example.app`) depuis la Play Console, le collent dans une fenêtre de navigation privée et s'inquiètent devant une page blanche HTTP 404. Ce comportement est délibéré : Google masque les applications privées derrière une erreur 404 pour tout navigateur non connecté à un compte membre du Google Group autorisé.",
          "Les sondes anonymes recevront donc toujours un code 404. Un vrai blocage de configuration n'existe que lorsqu'un membre connecté à `gootester-community@googlegroups.com` voit toujours 404 sur le web ou tombe sur « Élément introuvable » à l'ouverture du Google Play Store sur Android."
        ],
        bullets: [
          "Ne testez jamais votre lien d'opt-in en mode navigation privée (Incognito) ou hors session.",
          "Vérifiez que vous partagez bien `play.google.com/apps/testing/<package>` et non une URL d'administration Play Console.",
          "Assurez-vous que le compte Google actif dans l'application Play Store du téléphone est identique à celui de l'opt-in web."
        ]
      },
      {
        heading: "2. Débloquer l'Aperçu de la publication et la Publication gérée",
        paragraphs: [
          "Dans plus de 70 % des cas, le développeur a ajouté `gootester-community@googlegroups.com` sous l'onglet Testeurs et cliqué sur Enregistrer, sans aller dans « Aperçu de la publication » (Publishing overview) dans le menu gauche pour cliquer sur « Envoyer les modifications pour examen ». Tant que ce lot reste en brouillon, le groupe n'est pas propagé aux serveurs Play.",
          "De même, si la « Publication gérée » (Managed publishing) est activée, les changements pourtant approuvés par Google restent en attente jusqu'à un clic manuel sur « Publier les modifications ». Désactivez la Publication gérée pendant le test fermé ou libérez immédiatement la file."
        ],
        bullets: [
          "Ouvrez l'Aperçu de la publication et envoyez toutes les modifications en attente d'examen.",
          "Vérifiez que la Publication gérée ne retient aucune mise à jour déjà approuvée.",
          "Confirmez que votre première release `.aab` est passée au statut « Disponible pour les testeurs sélectionnés »."
        ]
      },
      {
        heading: "3. Résoudre « Élément introuvable » lié aux restrictions de Pays/Régions",
        paragraphs: [
          "Lorsqu'un testeur parvient à cliquer sur « Devenir testeur » sur le web mais que l'application Google Play Store sur mobile affiche « Élément introuvable » (Item not found), l'origine est presque toujours la liste des Pays/régions du canal fermé. Un canal de test fermé n'hérite pas automatiquement des pays ajoutés ultérieurement en Production.",
          "Rendez-vous dans Test fermé -> Gérer le canal -> Pays / régions, sélectionnez l'ensemble des 170+ pays disponibles, enregistrez puis soumettez via l'Aperçu de la publication. Si votre application est payante, passez-la temporairement en gratuit durant le test pour éviter les blocages de facturation locale."
        ],
        bullets: [
          "Activez tous les pays et régions directement à l'intérieur du canal de test fermé actif.",
          "En cas de cache persistant après opt-in, videz le cache de l'application Google Play Store (`com.android.vending`).",
          "L'horloge GOOtester attend la validation complète du lien avant de démarrer."
        ]
      }
    ],
    checklist: [
      "Le bouton « Google Groups » est coché dans Testeurs avec l'adresse exacte `gootester-community@googlegroups.com`.",
      "Les 170+ pays et régions sont activés directement dans le canal de test fermé.",
      "L'Aperçu de la publication ne contient plus aucun changement non envoyé ni retenu.",
      "Le navigateur d'opt-in et le Play Store du smartphone utilisent exactement le même compte Google."
    ],
    faqs: [
      {
        question: "Combien de temps prend la première validation d'un canal de test fermé par Google ?",
        answer:
          "Sur un compte personnel récent, le premier examen des règles prend généralement entre 24 heures et 5 jours ouvrés avant que le lien Web d'opt-in ne devienne actif."
      },
      {
        question: "Pourquoi les testeurs internationaux voient-ils « Élément introuvable » alors que la Production couvre le monde entier ?",
        answer:
          "Chaque canal de test fermé possède sa propre table de Pays/régions indépendante de la Production. Il faut activer tous les pays directement dans la gestion du canal fermé."
      },
      {
        question: "Est-ce que je perds des jours GOOtester pendant que je corrige une erreur 404 ?",
        answer:
          "Non. Le décompte de service GOOtester ne commence qu'une fois la configuration `gootester-community@googlegroups.com` et le lien d'opt-in vérifiés."
      }
    ]
  },
  {
    langCode: "fr",
    nativeLangName: "Français",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/fr/guides/production-access-rejected-fix",
    title: "Accès à la Production Refusé (« Tests supplémentaires requis ») : Plan de Relance Cycle 2",
    subtitle:
      "Méthode d'ingénierie pour surmonter le refus « Apply for production access: More testing required » sans supprimer votre `applicationId`, avec marge humaine et correctifs AAB.",
    metaTitle: "Corriger Accès à la Production Refusé Google Play — GOOtester",
    metaDescription:
      "Accès à la production refusé (« Tests supplémentaires requis ») Google Play : relancez le Cycle 2 sur le même applicationId avec 15–25 testeurs et updates AAB.",
    directAnswer:
      "Si votre accès à la production est refusé avec la mention « Tests supplémentaires requis », ne supprimez ni l'application ni son `applicationId`. Lancez un Cycle 2 sur le même package avec 15 à 25 vrais testeurs durant 16 à 24 jours, publiez 2 à 3 mises à jour `.aab` correctives et détaillez chaque `versionCode` dans le formulaire.",
    ctaPrimaryLabel: "Démarrer la relance Cycle 2 ($12–$20)",
    backToHubLabel: "Retour à l'accueil Français (/fr)",
    sections: [
      {
        heading: "1. Comprendre les vraies raisons du refus « Tests supplémentaires requis »",
        paragraphs: [
          "Recevoir `More testing required` après deux semaines d'attente est décourageant, d'autant que Google ne détaille volontairement pas le critère précis ayant échoué afin d'éviter le contournement de ses filtres. Ce refus impose un nouveau cycle complet de 14 jours consécutifs de test fermé avant que le bouton de candidature ne se réactive.",
          "Les équipes Google croisent quatre signaux : stabilité continue au-dessus de 12 opt-ins actifs, diversité d'appareils réels (à l'opposé des échanges « test-for-test » abandonnés après dix secondes), présence de mises à jour `versionCode` durant la période et précision technique des réponses aux trois questions du dossier."
        ],
        bullets: [
          "Corrigez l'intégralité des crashs, ANR et anomalies d'affichage dans Android Vitals et le Rapport de pré-lancement.",
          "Vérifiez que les identifiants de test renseignés dans « Accès à l'application » fonctionnent sans blocage 2FA.",
          "Bannissez les réponses vagues d'une phrase au profit d'un journal d'ingénierie précis."
        ]
      },
      {
        heading: "2. Pourquoi supprimer l'application pour changer d'`applicationId` est contre-productif",
        paragraphs: [
          "Une rumeur fréquente sur les forums conseille d'abandonner `com.studio.app` après un refus pour recréer `com.studio.app2`. Non seulement cela fait perdre plusieurs jours d'examen initial et casse vos clés SHA-1 Firebase, clients OAuth et achats intégrés, mais le ré-envoi répété du même binaire sous d'autres noms éveille les détections anti-abus de la Play Console.",
          "Conserver votre `applicationId` d'origine devient au contraire un atout décisif lors du Cycle 2 : la lignée continue de `versionCode` entre le Cycle 1 et le Cycle 2 prouve à l'examinateur une maturation sérieuse du produit."
        ],
        bullets: [
          "Conservez votre `applicationId` existant ainsi que votre canal de test fermé actuel.",
          "Ajoutez un bouton simple « Envoyer un retour / Signaler un bug » dans les paramètres de l'app avant le Cycle 2.",
          "Passez sur une cohorte élargie de 15 testeurs / 16 jours ($12 Standard) ou 25 testeurs / 24 jours ($20 Premium)."
        ]
      },
      {
        heading: "3. Exécuter le Cycle 2 avec correctifs `.aab` et preuves documentées",
        paragraphs: [
          "Avant le Jour 1 du Cycle 2, validez la tenue mémoire et graphique sur matériel ARM64 physique (dans les offres Standard et Premium de GOOtester, les mesures ADB QA RAM PSS et `gfxinfo` sont suivies dans un panneau séparé et ne comptent jamais comme testeurs humains). Publiez ensuite 2 à 3 nouvelles versions `.aab` résolvant les retours concrets des participants.",
          "Lors de la nouvelle demande d'accès à la production, citez chaque `versionCode` livré, les bogues corrigés et le taux de 0 % de crash dans Android Vitals. Rappelez-vous que seul Google Play décide de l'approbation finale : fuyez toute promesse d'« approbation 100 % garantie »."
        ],
        bullets: [
          "Déployez des versions `.aab` vers les jours 5 et 11 accompagnées de notes de version détaillées.",
          "Associez chaque retour utilisateur au `versionCode` correctif correspondant dans la question 2 du formulaire.",
          "Protégez l'isolation de votre compte en utilisant uniquement le groupe `gootester-community@googlegroups.com`."
        ]
      }
    ],
    checklist: [
      "L'`applicationId` d'origine a été conservé sans création de fiche dupliquée.",
      "Tous les crashs et avertissements du Rapport de pré-lancement et d'Android Vitals sont résolus.",
      "Le Cycle 2 tourne avec une marge de sécurité de 15 à 25 vrais testeurs humains et jours tampons.",
      "Les 3 réponses de candidature s'appuient sur 2 à 3 mises à jour `.aab` réelles et documentées."
    ],
    faqs: [
      {
        question: "Un refus « Tests supplémentaires requis » entraîne-t-il une pénalité sur mon compte Play Console ?",
        answer:
          "Non. Tant que votre application respecte les règles de contenu et de sécurité, il s'agit d'une demande de validation qualité supplémentaire avant mise en ligne publique, et non d'un avertissement disciplinaire."
      },
      {
        question: "Combien de jours faut-il re-tester lors du Cycle 2 après un refus ?",
        answer:
          "La Play Console impose un nouveau cycle complet de 14 jours consécutifs de test fermé avant de rouvrir le formulaire. Les fenêtres de 16 jours ($12 Standard) ou 24 jours ($20 Premium) offrent une marge tampon idéale."
      },
      {
        question: "Le forfait Premium ($20) garantit-il la validation au second passage ?",
        answer:
          "Aucune plateforme honnête ne peut garantir une validation car Google LLC décide seul. Le forfait Premium réunit 25 vrais testeurs sur 24 jours, un suivi multi-versions et une QA ADB séparée pour consolider au maximum vos preuves techniques."
      }
    ]
  },

  // =========================================================================
  // 10. HINDI (hi — हिन्दी)
  // =========================================================================
  {
    langCode: "hi",
    nativeLangName: "हिन्दी",
    topicSlug: "12-testers-14-days",
    englishCanonicalEquivalent: "/blog/google-play-12-testers-14-days-complete-guide",
    canonicalPath: "/hi/guides/12-testers-14-days",
    title: "Google Play Closed Testing 12 Testers 14 Days संपूर्ण गाइड (2026 संस्करण)",
    subtitle:
      "Personal डेवलपर अकाउंट के लिए Closed Testing ट्रैक सेटअप, लगातार 14 दिनों तक 12+ असली टेस्टर्स की निरंतरता, AAB अपडेट्स और Production Access आवेदन की पूरी प्रक्रिया।",
    metaTitle: "Google Play 12 Testers 14 Days संपूर्ण हिन्दी गाइड — GOOtester",
    metaDescription:
      "Google Play Closed Testing 12 Testers 14 Days नियम की पूरी तकनीकी गाइड: Google Groups सेटअप, लगातार Opt-in निरंतरता, AAB अपडेट्स और Production Access तैयारी।",
    directAnswer:
      "13 नवंबर 2023 के बाद बने हर Google Play Personal डेवलपर अकाउंट को अपने प्रत्येक नए ऐप के लिए Closed Testing ट्रैक पर कम से कम 12 असली मानव टेस्टर्स को लगातार 14 दिनों तक Opt-in रखना अनिवार्य है, तभी Production Access आवेदन का बटन अनलॉक होता है।",
    ctaPrimaryLabel: "14-दिन का कैंपेन शुरू करें ($6–$20)",
    backToHubLabel: "हिन्दी मुख्य पृष्ठ पर वापस जाएं (/hi)",
    sections: [
      {
        heading: "1. Play Console का लगातार 14-दिन Opt-in काउंटर कैसे काम करता है?",
        paragraphs: [
          "Google Play Console प्रत्येक पैकेज (`applicationId`) की प्रगति को 24-घंटे के क्रमिक अंतरालों में जांचता है। केवल `.aab` फ़ाइल अपलोड करने या ईमेल सूची सहेजने से आधिकारिक गिनती शुरू नहीं होती; पहले आपके शुरुआती Closed Testing रिलीज़ को Google की नीति समीक्षा पास करनी होती है और कम से कम 12 अलग-अलग Google खातों को वेब Opt-in लिंक पर सहमति देनी होती है।",
          "चूँकि यह नियम कुल दिनों के बजाय 'बिना रुके लगातार दिनों' को मापता है, इसलिए ठीक 12 लोगों के साथ शून्य मार्जिन पर चलना जोखिम भरा होता है: यदि 10वें दिन एक भी व्यक्ति ग्रुप छोड़ दे या Opt-in हटा ले, तो संख्या 11 पर गिरकर श्रृंखला तोड़ सकती है। 15 टेस्टर्स / 16 दिन ($12 Standard) या 25 टेस्टर्स / 24 दिन ($20 Premium) का सुरक्षा मार्जिन इस जोखिम से बचाता है।"
        ],
        bullets: [
          "Internal Testing और Open Testing ट्रैक्स 12 टेस्टर्स / 14 दिन की शर्त में कभी नहीं गिने जाते।",
          "Personal अकाउंट के अंतर्गत हर नए `applicationId` को अपना अलग 14-दिन का चक्र पूरा करना होता है।",
          "GOOtester की सर्विस घड़ी पेमेंट के समय नहीं, बल्कि `gootester-community@googlegroups.com` सेटअप सत्यापित होने के बाद शुरू होती है।"
        ]
      },
      {
        heading: "2. बिना पासवर्ड या एडमिन एक्सेस साझा किए सुरक्षित Google Groups सेटअप",
        paragraphs: [
          "Play Console के 'Users and permissions' में किसी अनजान थर्ड-पार्टी को एडमिन अनुमति देना आपके खाते को Associated Account Ban के गंभीर खतरे में डालता है। सुरक्षित इंजीनियरिंग तरीका Closed Testing ट्रैक के Testers टैब में केवल एक Google Group ईमेल जोड़ना है।",
          "Google Groups चुनकर `gootester-community@googlegroups.com` दर्ज करें, Closed Track में सभी देश/क्षेत्र सक्षम करें और Publishing overview में बदलाव रिव्यू के लिए भेजें — इससे आपकी साइनिंग कीस्टोर (`.jks`) और कंसोल नियंत्रण 100% आपके पास रहता है। साथ ही Standard और Premium प्लान में वास्तविक ARM64 फ़ोन पर होने वाला ADB QA (RAM PSS, `gfxinfo` जैंक, क्रैश/ANR जांच) पूरी तरह अलग पैनल में रखा जाता है और मानव टेस्टर्स में कभी नहीं गिना जाता।"
        ],
        bullets: [
          "Closed testing -> Testers टैब में Google Groups चुनें और सटीक `gootester-community@googlegroups.com` लिखें।",
          "सीधे Closed Testing ट्रैक के Countries/regions टैब में सभी 170+ देशों को सक्रिय करें।",
          "बाएं मेनू के Publishing overview में लंबित सभी बदलावों को 'Send changes for review' करें।"
        ]
      },
      {
        heading: "3. निरंतर `.aab` सुधार अपडेट्स और Production Access प्रश्नावली की तैयारी",
        paragraphs: [
          "14 दिन पूरे होने पर केवल आवेदन फ़ॉर्म खुलता है; Production Access स्वीकार या अस्वीकार करने का अंतिम निर्णय केवल Google Play लेता है। समीक्षक देखते हैं कि क्या आपने टेस्टिंग के दौरान वास्तविक बग सुधार किए या पूरे दो हफ़्तों तक `versionCode 1` को बिना किसी बदलाव के छोड़ दिया।",
          "टेस्टिंग अवधि में टेस्टर्स के फ़ीडबैक के आधार पर 2 से 3 नए `.aab` अपडेट्स (`v1.0.0 → v1.0.1 → v1.0.2`) पब्लिश करें, Android Vitals में क्रैश/ANR दर शून्य रखें और फ़ॉर्म के तीनों प्रश्नों में प्रत्येक `versionCode` के ठोस तकनीकी सुधार दर्ज करें।"
        ],
        bullets: [
          "14-दिन की अवधि में स्पष्ट रिलीज़ नोट्स के साथ कम से कम 2 `.aab` अपडेट्स रोलआउट करें।",
          "लॉगिन स्क्रीन वाले ऐप के लिए 'App access' अनुभाग में कार्यशील डेमो लॉगिन क्रेडेंशियल दें।",
          "Production Access प्रश्नावली में सामान्य वाक्यों के बजाय सटीक `versionCode` और हल किए गए बग्स लिखें।"
        ]
      }
    ],
    checklist: [
      "Closed Testing `.aab` रिलीज़ पर हरा स्टेटस 'Available to selected testers' दिख रहा है।",
      "Google Groups में `gootester-community@googlegroups.com` सहेजा गया है और ट्रैक पर सभी देश सक्षम हैं।",
      "Publishing overview या Managed publishing में कोई भी बदलाव लंबित नहीं है।",
      "2–3 `versionCode` अपडेट्स की योजना तैयार है और Android Vitals में 0 क्रैश/ANR हैं।"
    ],
    faqs: [
      {
        question: "क्या GOOtester से Google Play Production Access अप्रूवल की 100% गारंटी मिलती है?",
        answer:
          "नहीं। ऐप का मूल्यांकन करने और Production Access देने का अधिकार केवल Google Play के पास है। GOOtester असली मानव टेस्टर्स का समन्वय, अलग ADB QA डेटा और पारदर्शी तकनीकी साक्ष्य उपलब्ध कराता है — झूठी गारंटी या नकली रिव्यू नहीं।"
      },
      {
        question: "क्या असली फ़ोन पर चलने वाला ऑटोमेटेड ADB QA 12 मानव टेस्टर्स में जुड़ता है?",
        answer:
          "बिल्कुल नहीं। Standard ($12) और Premium ($20) प्लान का फ़िज़िकल ARM64 ADB QA अलग Automated QA पैनल में ट्रैक होता है और 12–25 मानव टेस्टर्स की गिनती में कभी शामिल नहीं किया जाता।"
      },
      {
        question: "मेरे GOOtester प्लान के 14 या 21 दिन कब से गिने जाते हैं?",
        answer:
          "चेकआउट पेमेंट के तुरंत बाद कभी नहीं। हमारी सर्विस घड़ी तभी शुरू होती है जब आपके Closed Testing ट्रैक पर `gootester-community@googlegroups.com` और Opt-in लिंक सत्यापित हो जाते हैं।"
      }
    ]
  },
  {
    langCode: "hi",
    nativeLangName: "हिन्दी",
    topicSlug: "fix-item-not-found-404",
    englishCanonicalEquivalent: "/errors/item-not-found-testing-url",
    canonicalPath: "/hi/guides/fix-item-not-found-404",
    title: "Google Play Closed Testing लिंक में HTTP 404 और 'Item not found' एरर कैसे ठीक करें",
    subtitle:
      "जब वेब Opt-in URL (`play.google.com/apps/testing/<package>`) ब्राउज़र में 404 दिखाए या Play Store ऐप में 'Item not found' आए, तो उसका सटीक समाधान।",
    metaTitle: "Google Play Closed Testing 404 & Item Not Found समाधान — GOOtester",
    metaDescription:
      "Google Play Closed Testing Opt-in URL के HTTP 404 और Play Store 'Item not found' एरर को Publishing overview, देश सेटिंग्स और Google Groups से ठीक करें।",
    directAnswer:
      "Google Play Closed Testing लिंक पर HTTP 404 या 'Item not found' आने के चार मुख्य कारण होते हैं: Incognito मोड में बिना अधिकृत लॉगिन के लिंक खोलना, Publishing overview में बदलाव रिव्यू के लिए न भेजना, Closed ट्रैक में देश सक्षम न करना, या शुरुआती रिलीज़ का अभी रिव्यू में होना।",
    ctaPrimaryLabel: "ट्रैक सत्यापित करें और 14 दिन शुरू करें ($6–$20)",
    backToHubLabel: "हिन्दी मुख्य पृष्ठ पर वापस जाएं (/hi)",
    sections: [
      {
        heading: "1. Incognito मोड में Closed Testing लिंक खोलने पर हमेशा HTTP 404 क्यों आता है?",
        paragraphs: [
          "कई डेवलपर्स Play Console से वेब Opt-in लिंक (`https://play.google.com/apps/testing/com.example.app`) कॉपी करके जांचने के लिए Chrome Incognito विंडो में खोलते हैं और HTTP 404 पेज देखकर घबरा जाते हैं। यह लिंक खराबी नहीं बल्कि Google की सुरक्षा डिज़ाइन है: अनपब्लिश्ड पैकेज नामों को छुपाने के लिए अधिकृत Google Group से बाहर के हर ब्राउज़र को जानबूझकर 404 दिखाया जाता है।",
          "इसलिए बिना लॉगिन की जांच हमेशा 404 देगी। वास्तविक कॉन्फ़िगरेशन समस्या तभी होती है जब `gootester-community@googlegroups.com` से जुड़ा लॉग-इन खाता भी वेब पर 404 देखे या सहमति देने के बाद Android फ़ोन के Play Store में 'Item not found' दिखाई दे।"
        ],
        bullets: [
          "Closed Testing Opt-in लिंक को कभी भी Incognito विंडो या बिना लॉगिन वाले टूल से न जांचें।",
          "सुनिश्चित करें कि लिंक `play.google.com/apps/testing/<package>` फ़ॉर्मेट में है, न कि आंतरिक कंसोल URL।",
          "वेब ब्राउज़र में Opt-in करने वाला Google खाता और फ़ोन के Play Store में सक्रिय खाता एक ही होना चाहिए।"
        ]
      },
      {
        heading: "2. Publishing Overview और Managed Publishing में अटके बदलावों को रिलीज़ करना",
        paragraphs: [
          "70% से अधिक मामलों में डेवलपर Testers टैब में `gootester-community@googlegroups.com` जोड़कर Save तो कर देते हैं, लेकिन बाएं मेनू के Publishing overview में जाकर 'Send changes for review' बटन दबाना भूल जाते हैं। जब तक यह बैच रिव्यू होकर पब्लिश नहीं होता, Google Group लिंक सक्रिय नहीं होता।",
          "इसके अलावा यदि Managed publishing चालू है, तो Google द्वारा बदलाव स्वीकृत होने के बाद भी जब तक आप स्वयं 'Publish changes' पर क्लिक नहीं करते, Opt-in पेज बंद रहता है। Closed Testing के दौरान Managed publishing बंद रखें या स्वीकृत बदलाव तुरंत पब्लिश करें।"
        ],
        bullets: [
          "Publishing overview खोलें और लंबित सभी बदलावों को तुरंत रिव्यू के लिए भेजें।",
          "जांचें कि Managed publishing किसी स्वीकृत बदलाव को रोक तो नहीं रहा है।",
          "पुष्टि करें कि पहले `.aab` रिलीज़ का स्टेटस 'In review' से बदलकर 'Available to selected testers' हो गया है।"
        ]
      },
      {
        heading: "3. देशों (Countries/Regions) की कमी से आने वाले 'Item not found' को ठीक करना",
        paragraphs: [
          "यदि वेब पर 'Become a tester' बटन काम कर रहा है लेकिन फ़ोन के Google Play Store ऐप में 'Item not found' दिखता है, तो इसका कारण लगभग हमेशा Closed Testing ट्रैक की Countries/regions सूची होती है। Closed Testing ट्रैक बाद में Production में जोड़े गए देशों को स्वतः कॉपी नहीं करता।",
          "Closed testing -> Manage track -> Countries / regions में जाएं, सभी 170+ उपलब्ध देशों को जोड़ें, सेव करें और Publishing overview से सबमिट करें। यदि आपका ऐप पेड (Paid) है, तो क्षेत्रीय भुगतान अवरोध से बचने के लिए टेस्टिंग के दौरान इसे अस्थायी रूप से मुफ़्त रखें।"
        ],
        bullets: [
          "सक्रिय Closed Testing ट्रैक के भीतर सभी 170+ देशों और क्षेत्रों को सक्षम करें।",
          "Opt-in के तुरंत बाद कैश अटकने पर फ़ोन में Google Play Store (`com.android.vending`) का कैश साफ़ करें।",
          "GOOtester की सेवा अवधि लिंक पूरी तरह सत्यापित होने के बाद ही शुरू होती है।"
        ]
      }
    ],
    checklist: [
      "Testers टैब में 'Google Groups' चुना गया है और `gootester-community@googlegroups.com` बिना किसी त्रुटि के दर्ज है।",
      "Closed Testing ट्रैक के अपने Countries/regions टैब में सभी 170+ देश जोड़े जा चुके हैं।",
      "Publishing overview में कोई भी अनसेंट या रुका हुआ बदलाव शेष नहीं है।",
      "वेब Opt-in ब्राउज़र और फ़ोन के Play Store ऐप में समान Google ईमेल सक्रिय है।"
    ],
    faqs: [
      {
        question: "नए ऐप के पहले Closed Testing रिव्यू और Opt-in लिंक चालू होने में कितना समय लगता है?",
        answer:
          "नए Personal डेवलपर खातों पर शुरुआती नीति समीक्षा में सामान्यतः 24 घंटे से 5 कार्यदिवस लगते हैं। ट्रैक उपलब्ध होते ही ग्रुप सदस्यों के लिए लिंक खुल जाता है।"
      },
      {
        question: "Production में सभी देश खुले होने के बावजूद Closed Testing में 'Item not found' क्यों आता है?",
        answer:
          "क्योंकि प्रत्येक Closed Testing ट्रैक की देश सूची Production से अलग होती है। आपको Closed testing -> Manage track -> Countries / regions में जाकर सीधे देश जोड़ने होंगे।"
      },
      {
        question: "क्या 404 एरर ठीक करते समय मेरे GOOtester प्लान के दिन कम हो जाएंगे?",
        answer:
          "नहीं। GOOtester की सर्विस घड़ी पेमेंट के समय नहीं, बल्कि `gootester-community@googlegroups.com` और Opt-in लिंक के सफल सत्यापन के बाद ही चलती है।"
      }
    ]
  },
  {
    langCode: "hi",
    nativeLangName: "हिन्दी",
    topicSlug: "production-access-rejected-fix",
    englishCanonicalEquivalent: "/errors/production-access-more-testing-required",
    canonicalPath: "/hi/guides/production-access-rejected-fix",
    title: "Production Access Rejection Fix ('More testing required'): Cycle 2 रिकवरी गाइड",
    subtitle:
      "'Apply for production access: More testing required' रिजेक्शन के बाद बिना `applicationId` बदले उच्च टेस्टर मार्जिन और AAB अपडेट्स के साथ सफल पुनरावेदन की रणनीति।",
    metaTitle: "Production Access Rejection Fix (More Testing Required) — GOOtester",
    metaDescription:
      "Google Play 'More testing required' Production Access Rejection Fix: अपना applicationId सुरक्षित रखें, 15–25 टेस्टर्स के साथ Cycle 2 और AAB अपडेट्स चलाएं।",
    directAnswer:
      "यदि 'More testing required' के कारण आपका Production Access आवेदन अस्वीकार हो गया है, तो ऐप डिलीट न करें और `applicationId` न बदलें। उसी पैकेज पर 15–25 असली टेस्टर्स के साथ 16–24 दिनों का Cycle 2 चलाएं, फ़ीडबैक आधारित 2–3 नए `.aab` अपडेट्स रिलीज़ करें और पुनः आवेदन में प्रत्येक `versionCode` का विवरण लिखें।",
    ctaPrimaryLabel: "Cycle 2 रिकवरी प्लान शुरू करें ($12–$20)",
    backToHubLabel: "हिन्दी मुख्य पृष्ठ पर वापस जाएं (/hi)",
    sections: [
      {
        heading: "1. Google Play 'More testing required' रिजेक्शन क्यों देता है?",
        paragraphs: [
          "दो हफ़्तों के इंतज़ार के बाद `More testing required` ईमेल मिलना निराशाजनक होता है, ख़ासकर इसलिए क्योंकि दुरुपयोग रोकने के लिए Google सटीक विफलता बिंदु का खुलासा नहीं करता। रिजेक्शन के बाद Play Console पुनः आवेदन बटन खोलने से पहले 14 लगातार दिनों का एक और Closed Testing चक्र अनिवार्य कर देता है।",
          "समीक्षा प्रणाली चार संकेतों को एक साथ देखती है: 12 सक्रिय Opt-in से नीचे कभी न गिरने वाली निरंतरता, 'test-for-test' ऐप्स की तरह 10 सेकंड खोलकर अनइंस्टॉल करने के बजाय वास्तविक डिवाइस उपयोग, 14 दिनों के भीतर किए गए `versionCode` सुधार अपडेट्स, और तीनों प्रश्नों के ठोस तकनीकी उत्तर।"
        ],
        bullets: [
          "Android Vitals और Pre-launch report में मौजूद सभी क्रैश, ANR और UI ओवरलैप चेतावनियों को दूर करें।",
          "'App access' में दिए गए डेमो लॉगिन खाते की वैधता जांचें ताकि समीक्षक बिना रुकावट ऐप खोल सकें।",
          "एक लाइन के अस्पष्ट उत्तर छोड़कर वास्तविक इंजीनियरिंग सुधार लॉग तैयार करें।"
        ]
      },
      {
        heading: "2. ऐप डिलीट करके नया `applicationId` बनाना क्यों नुकसानदेह है?",
        paragraphs: [
          "कई फ़ोरम में यह ग़लत सलाह दी जाती है कि रिजेक्शन के बाद `com.studio.app` को हटाकर `com.studio.app2` नाम से नया ऐप बना लें। ऐसा करने से न केवल शुरुआती रिव्यू में फिर कई दिन बर्बाद होते हैं और Firebase SHA-1, Google OAuth व इन-ऐप पेमेंट टूट जाते हैं, बल्कि एक ही बाइनरी को अलग नाम से बार-बार अपलोड करना Play Console के स्पैम फ़िल्टर को ट्रिगर करता है।",
          "मूल `applicationId` पर बने रहना Cycle 2 में आपके पक्ष में काम करता है: Cycle 1 से Cycle 2 तक की निरंतर `versionCode` श्रृंखला समीक्षक को प्रमाणित करती है कि आपने फ़ीडबैक के आधार पर ऐप को गंभीरता से परिपक्व किया है।"
        ],
        bullets: [
          "अपना मौजूदा `applicationId` और Closed Testing ट्रैक बिना हटाए सुरक्षित रखें।",
          "Cycle 2 शुरू करने से पहले ऐप की Settings में एक सरल 'Send Feedback / Report Bug' विकल्प जोड़ें।",
          "ड्रॉपआउट जोखिम समाप्त करने के लिए 15 टेस्टर्स / 16 दिन ($12 Standard) या 25 टेस्टर्स / 24 दिन ($20 Premium) चुनें।"
        ]
      },
      {
        heading: "3. Cycle 2 में `.aab` अपडेट्स और प्रमाण-आधारित प्रश्नावली उत्तर",
        paragraphs: [
          "Cycle 2 के पहले दिन से पूर्व वास्तविक ARM64 फ़ोन पर मेमोरी और फ़्रेम स्थिरता जांचें (GOOtester Standard और Premium में RAM PSS व `gfxinfo` ADB QA अलग पैनल में ट्रैक होता है और कभी मानव टेस्टर्स में नहीं गिना जाता)। इसके बाद टेस्टिंग के दौरान 2 से 3 नए `.aab` बिल्ड्स पब्लिश करें जो वास्तविक यूज़र फ़ीडबैक को हल करें।",
          "दोबारा Production Access के लिए आवेदन करते समय प्रत्येक `versionCode` में किए गए UI/लॉजिक सुधार और Android Vitals के 0% क्रैश डेटा का स्पष्ट उल्लेख करें। ध्यान रखें: अंतिम स्वीकृति का निर्णय केवल Google Play लेता है, इसलिए '100% गारंटीड अप्रूवल' का दावा करने वालों से बचें।"
        ],
        bullets: [
          "Cycle 2 के 5वें और 11वें दिन के आसपास विस्तृत रिलीज़ नोट्स के साथ नए `.aab` अपडेट्स जारी करें।",
          "प्रश्नावली के दूसरे प्रश्न में प्रत्येक टेस्टर फ़ीडबैक को संबंधित सुधार `versionCode` से जोड़ें।",
          "बिना कंसोल पासवर्ड साझा किए केवल `gootester-community@googlegroups.com` ग्रुप के माध्यम से सुरक्षित समन्वय रखें।"
        ]
      }
    ],
    checklist: [
      "मूल `applicationId` को बनाए रखा गया है और कोई डुप्लिकेट पैकेज नहीं बनाया गया।",
      "Pre-launch report और Android Vitals की सभी त्रुटियाँ Cycle 2 से पहले हल कर ली गई हैं।",
      "Cycle 2 को 15–25 असली मानव टेस्टर्स और बफ़र दिनों के सुरक्षित मार्जिन के साथ चलाया गया है।",
      "Production Access के तीनों उत्तरों में 2–3 वास्तविक `.aab` अपडेट्स के ठोस प्रमाण शामिल हैं।"
    ],
    faqs: [
      {
        question: "क्या 'More testing required' रिजेक्शन से मेरे Play Console अकाउंट पर पॉलिसी स्ट्राइक लगती है?",
        answer:
          "नहीं। जब तक आपका ऐप सामग्री और सुरक्षा नीतियों का पालन करता है, यह केवल पब्लिक लॉन्च से पहले अतिरिक्त परीक्षण की आवश्यकता है, अकाउंट पर कोई दंडात्मक स्ट्राइक नहीं।"
      },
      {
        question: "Production Access रिजेक्ट होने के बाद Cycle 2 में कितने दिन दोबारा टेस्टिंग करनी होती है?",
        answer:
          "आवेदन बटन दोबारा खुलने के लिए Play Console सामान्यतः 14 लगातार दिनों का नया Closed Testing चक्र मांगता है। बफ़र दिनों वाले 16 दिन ($12) या 24 दिन ($20) के प्लान सुरक्षित रहते हैं।"
      },
      {
        question: "क्या Premium ($20) प्लान से दूसरी बार में अप्रूवल की पक्की गारंटी होती है?",
        answer:
          "कोई भी ईमानदार प्लेटफ़ॉर्म अप्रूवल की गारंटी नहीं दे सकता क्योंकि अंतिम अधिकार केवल Google LLC का है। Premium प्लान 25 असली टेस्टर्स, 24 दिन की अवधि, मल्टी-रिलीज़ इतिहास और अलग ADB QA डेटा देकर आपके तकनीकी साक्ष्य को सबसे मज़बूत बनाता है।"
      }
    ]
  },
  ...WAVE7_I18N_PILLAR_GUIDES
]);

const EMPTY_FROZEN_LIST = Object.freeze([]);

const GUIDES_BY_LANG_AND_TOPIC = Object.freeze(
  Object.fromEntries(
    I18N_PILLAR_GUIDES.map((guide) => [`${guide.langCode}:${guide.topicSlug}`, guide])
  )
);

const GUIDES_BY_LANG = deepFreeze(
  ALL_SUPPORTED_I18N_LANGS.reduce((acc, lang) => {
    acc[lang] = I18N_PILLAR_GUIDES.filter((guide) => guide.langCode === lang);
    return acc;
  }, {})
);

const GUIDES_BY_TOPIC = deepFreeze(
  I18N_GUIDE_TOPIC_SLUGS.reduce((acc, slug) => {
    acc[slug] = I18N_PILLAR_GUIDES.filter((guide) => guide.topicSlug === slug);
    return acc;
  }, {})
);

export function getWave6I18nHubByLang(langCode) {
  const clean = normalizeLookupKey(langCode);
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE6_I18N_LANDING_HUBS, clean)) {
    return null;
  }
  return WAVE6_I18N_LANDING_HUBS[clean] || null;
}

export function getI18nPillarGuide(langCode, topicSlug) {
  if (topicSlug === undefined && typeof langCode === "string") {
    const cleanedPath = normalizeLookupKey(langCode);
    const pathMatch = cleanedPath.match(/^([a-z]{2})\/guides\/([a-z0-9-]+)$/);
    if (pathMatch) {
      return GUIDES_BY_LANG_AND_TOPIC[`${pathMatch[1]}:${pathMatch[2]}`] || null;
    }
    const colonMatch = cleanedPath.match(/^([a-z]{2}):([a-z0-9-]+)$/);
    if (colonMatch) {
      return GUIDES_BY_LANG_AND_TOPIC[`${colonMatch[1]}:${colonMatch[2]}`] || null;
    }
  }
  const cleanLang = normalizeLookupKey(langCode);
  const cleanTopic = normalizeLookupKey(topicSlug).replace(/^guides\//, "");
  if (!cleanLang || !cleanTopic) return null;
  return GUIDES_BY_LANG_AND_TOPIC[`${cleanLang}:${cleanTopic}`] || null;
}

export function getI18nGuidesByLang(langCode) {
  const cleanLang = normalizeLookupKey(langCode);
  if (!cleanLang || !Object.prototype.hasOwnProperty.call(GUIDES_BY_LANG, cleanLang)) {
    return EMPTY_FROZEN_LIST;
  }
  return GUIDES_BY_LANG[cleanLang] || EMPTY_FROZEN_LIST;
}

export function getI18nGuidesByTopic(topicSlug) {
  const cleanTopic = normalizeLookupKey(topicSlug).replace(/^guides\//, "");
  if (!cleanTopic || !Object.prototype.hasOwnProperty.call(GUIDES_BY_TOPIC, cleanTopic)) {
    return EMPTY_FROZEN_LIST;
  }
  return GUIDES_BY_TOPIC[cleanTopic] || EMPTY_FROZEN_LIST;
}
