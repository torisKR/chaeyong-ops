// Fictional fixture only. Never import the user's actual documents into tests.
export function fictionalProfile() {
  return {
    version: 1,
    candidate: {
      name: "가상 지원자",
      email: "fiction@example.invalid",
      phone: "010-0000-0000",
      location: "서울",
      summary:
        "사용자 입력을 검증하고 서비스 기능을 구현하는 가상 개발자입니다. 요구사항을 정리하고 구현과 테스트를 연결하며 동료와 코드 검토를 수행했습니다. 문서 생성 검증만을 위해 만든 가상 자료입니다.",
    },
    skills: [
      "JavaScript",
      "TypeScript",
      "Node.js",
      "입력 검증",
      "자동화 테스트",
    ],
    experiences: [
      {
        id: "exp-1",
        company: "가상회사",
        role: "소프트웨어 개발자",
        start: "2023-01",
        end: "2025-06",
        current: false,
        confirmed: true,
        duties: [
          "사용자 입력 요구사항을 정리하고 검증 로직을 구현했습니다.",
          "서비스 API와 관리 화면을 연결하고 오류 상황을 처리했습니다.",
          "배포 전 동작 검증을 위한 자동화 테스트를 작성하고 코드 검토를 수행했습니다.",
        ],
        achievements: [
          "반복 입력 절차를 자동화하는 관리 기능을 구현했습니다.",
          "업무 흐름과 오류 처리 기준을 문서로 정리했습니다.",
        ],
        projectIds: ["project-1"],
        issuer: {
          name: "가상회사 인사팀",
          address: "서울 가상구 가상로",
          contact: "hr@example.invalid",
        },
      },
    ],
    projects: [
      {
        id: "project-1",
        name: "가상 프로젝트",
        problem:
          "반복 입력과 검색 과정에서 사용자가 자료를 여러 번 확인해야 했습니다.",
        role: "입력 검증과 검색 화면 설계 및 구현",
        implementation: [
          "입력 항목과 오류 메시지의 기준을 정리하고 화면에 적용했습니다.",
          "자료 검색과 필터링을 구현하고 키보드 접근성을 확인했습니다.",
          "서버 응답 지연과 저장 실패를 재현하고 기존 자료 보존을 검증했습니다.",
        ],
        results: [
          "수작업 입력을 줄이는 기능을 구현했습니다.",
          "사용자 안내 문서와 동작 검증 자료를 정리했습니다.",
        ],
        skills: ["JavaScript", "Node.js"],
        links: ["https://example.invalid/fictional"],
        images: [],
        confirmed: true,
        evidence: {
          file: "cv.md",
          quote: "가상 프로젝트: 입력 검증과 검색 화면 설계 및 구현",
        },
      },
    ],
    education: [
      {
        id: "edu-1",
        school: "가상대학교",
        degree: "컴퓨터공학 학사",
        start: "2019-03",
        end: "2023-02",
        confirmed: true,
      },
    ],
  };
}
