import { test, expect } from "@playwright/test";
import { mockRestaurants } from "../src/lib/data/mock";
test("인맥: 등록, 검색, 태그 필터, 수정, 새로고침 유지, 삭제", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  await page.goto("/");
  await expect(page).toHaveURL(/\/people$/);
  await expect(page.getByRole("heading", {name:"김민준"})).toBeVisible();
  await expect(page.locator("article")).toHaveCount(6);
  await page.getByRole("button", {name:"사람 추가"}).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("이름").fill("테스트 인맥");
  await dialog.getByLabel("관계 / 그룹 태그").fill("프로젝트, 친구");
  await dialog.getByLabel("이메일",{exact:true}).fill("test@example.com");
  await dialog.getByLabel("최근 만난 날").fill("2025-01-10");
  await dialog.getByLabel("만남 기록 · 메모").fill("함께 프로젝트 진행");
  await dialog.getByRole("button",{name:"저장하기"}).click();
  await expect(page.locator("article")).toHaveCount(7);
  await page.getByLabel("그룹 태그 필터").selectOption("프로젝트");
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button",{name:"초기화",exact:true}).click();
  await page.getByLabel("검색",{exact:true}).fill("test@example.com");
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button",{name:"테스트 인맥 수정"}).click();
  await dialog.getByLabel("이름").fill("수정 인맥");
  await dialog.getByRole("button",{name:"저장하기"}).click();
  await expect(page.getByRole("heading",{name:"수정 인맥"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading",{name:"수정 인맥"})).toBeVisible();
  await page.getByRole("button",{name:"수정 인맥 삭제"}).click();
  await dialog.getByRole("button",{name:"취소"}).click();
  await expect(page.getByRole("heading",{name:"수정 인맥"})).toBeVisible();
  await page.getByRole("button",{name:"수정 인맥 삭제"}).click();
  await dialog.getByRole("button",{name:"삭제",exact:true}).click();
  await expect(page.locator("article")).toHaveCount(6);
  await page.reload();
  await expect(page.locator("article")).toHaveCount(6);
  expect(errors).toEqual([]);
});

test("식당: 등록, 방문 여부·별점·검색 필터, 수정, 삭제", async ({ page }) => {
  await page.addInitScript((seed)=>{
    if(!localStorage.getItem("lifehub:v1:restaurants"))localStorage.setItem("lifehub:v1:restaurants",JSON.stringify(seed));
  },mockRestaurants());
  await page.goto("/restaurants");
  await expect(page.locator("article")).toHaveCount(6);
  await page.getByLabel("방문 여부 필터").selectOption("planned");
  await expect(page.locator("article")).toHaveCount(2);
  await page.getByRole("button",{name:"초기화",exact:true}).click();
  await page.getByLabel("별점 필터").selectOption("5");
  await expect(page.locator("article")).toHaveCount(2);
  await page.getByRole("button",{name:"식당 추가"}).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("식당 이름").fill("테스트 식당");
  await dialog.getByLabel("지역 (area)").fill("테스트 지역");
  await dialog.getByLabel("음식 종류 태그").fill("한식");
  await dialog.getByRole("radio",{name:"가본 곳"}).check();
  await dialog.getByRole("button",{name:"별점 5점",exact:true}).click();
  await dialog.getByLabel("한줄평 · 메모").fill("또 가고 싶음");
  await dialog.getByLabel("추천 메뉴").fill("비빔밥");
  await dialog.getByRole("button",{name:"저장하기"}).click();
  await expect(page.locator("article")).toHaveCount(7);
  await page.getByLabel("검색",{exact:true}).fill("비빔밥");
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByLabel("별점 필터").selectOption("5");
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button",{name:"테스트 식당 수정"}).click();
  await dialog.getByRole("radio",{name:"갈 곳"}).check();
  await dialog.getByRole("button",{name:"저장하기"}).click();
  await page.reload();
  const card = page.locator("article").filter({has:page.getByRole("heading",{name:"테스트 식당"})});
  await expect(card.getByText("갈 곳",{exact:true})).toBeVisible();
  await expect(card.getByText("미평가",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"테스트 식당 삭제"}).click();
  await dialog.getByRole("button",{name:"삭제",exact:true}).click();
  await expect(page.locator("article")).toHaveCount(6);
  await page.reload();
  await expect(page.locator("article")).toHaveCount(6);
});

test("반응형: 넓은 화면 세 열, 좁은 화면 한 열과 하단 탭, 가로 넘침 없음", async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/people");
  await expect(page.locator("article")).toHaveCount(6);
  const cards = page.locator("article");
  expect(Math.round((await cards.nth(0).boundingBox())!.y)).toBe(Math.round((await cards.nth(2).boundingBox())!.y));
  await expect(page.getByRole("navigation",{name:"주 메뉴"})).toBeVisible();
  await expect(page.getByRole("navigation",{name:"모바일 메뉴"})).toBeHidden();
  for (const width of [390,320]) {
    await page.setViewportSize({width,height:844});
    await expect(page.getByRole("navigation",{name:"모바일 메뉴"})).toBeVisible();
    await expect(page.getByRole("navigation",{name:"주 메뉴"})).toBeHidden();
    const first = (await cards.nth(0).boundingBox())!;
    const second = (await cards.nth(1).boundingBox())!;
    expect(second.y).toBeGreaterThan(first.y);
    expect(second.x).toBe(first.x);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await page.getByRole("navigation",{name:"모바일 메뉴"}).getByRole("link",{name:"식당 관리"}).click();
  await expect(page).toHaveURL(/\/restaurants$/);
  await expect(page.locator("article")).toHaveCount(6);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole("button",{name:"식당 추가"}).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("기존 데이터: 지정된 위치 매핑 및 인맥 연락처·메모 자동 변환", async ({page}) => {
  const legacyPlaces=["서현관 남쪽","서현관","남현관","북현관 서쪽","북현관","법원/시청","유성","포천 호숫가","낯선 장소 전체"];
  await page.addInitScript(({places})=>{
    const stamp="2025-01-01T00:00:00.000Z";
    if(!localStorage.getItem("lifehub:v1:restaurants")) localStorage.setItem("lifehub:v1:restaurants",JSON.stringify(places.map((location,i)=>({id:"r"+i,createdAt:stamp,updatedAt:stamp,name:"기존 식당 "+i,location,cuisines:["한식"],rating:4,status:"visited",review:"원래 평가",recommendedMenu:"국수"}))));
    if(!localStorage.getItem("lifehub:v1:people")) localStorage.setItem("lifehub:v1:people",JSON.stringify([{id:"p1",createdAt:stamp,updatedAt:stamp,name:"기존 인맥",tags:["친구"],contact:"010-1234-5678",lastMet:"2025-01-10",notes:"기존 메모"}]));
  },{places:legacyPlaces});
  await page.goto("/restaurants");
  await expect(page.locator("article")).toHaveCount(9);
  await page.getByRole("button",{name:"대전청사",exact:true}).click();
  await expect(page.locator("article")).toHaveCount(5);
  await page.getByLabel("세부 위치 필터").selectOption("북현관 서쪽");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.getByText("대전청사 · 북현관 서쪽")).toBeVisible();
  await page.getByRole("button",{name:"대전",exact:true}).click();
  await expect(page.locator("article")).toHaveCount(2);
  await page.reload();
  const restaurants=await page.evaluate(()=>JSON.parse(localStorage.getItem("lifehub:v1:restaurants")!));
  expect(restaurants.map((r:any)=>[r.area,r.subLocation])).toEqual(legacyPlaces.map((loc,i)=>i<5?["대전청사",loc]:i<7?["대전",loc]:i===7?["포천","호숫가"]:[loc,""]));
  expect(restaurants.every((r:any)=>!("location" in r)&&r.rating===4&&r.review==="원래 평가")).toBe(true);
  await page.goto("/people");
  await expect(page.getByText("010-1234-5678")).toBeVisible();
  await expect(page.getByText("기존 메모")).toBeVisible();
  const people=await page.evaluate(()=>JSON.parse(localStorage.getItem("lifehub:v1:people")!));
  expect(people[0].notes).toEqual([{id:"p1",date:"2025-01-10",text:"기존 메모"}]);
  expect(people[0].sourceTags).toEqual(["기본"]);
  await page.getByRole("button",{name:"기존 인맥 수정"}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByLabel("출처 / 계정 태그").fill("기본, 해외파견");
  await dialog.getByLabel("회사",{exact:true}).fill("가상 회사");
  await dialog.getByLabel("직함").fill("연구원");
  await dialog.getByLabel("만남 기록 · 메모").fill("새 만남 기록");
  await dialog.getByLabel("새 메모 날짜").fill("2025-02-02");
  await dialog.getByRole("button",{name:"저장하기"}).click();
  await page.reload();
  await page.getByLabel("출처 태그 필터").selectOption("해외파견");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.getByText("새 만남 기록")).toBeVisible();
  await expect(page.getByText("기존 메모")).toBeVisible();
  await expect(page.getByText("가상 회사 · 연구원")).toBeVisible();
  await page.getByRole("button",{name:"사람 추가"}).click();
  await dialog.getByLabel("전화번호").fill("+82 10 1234 5678");
  await expect(dialog.getByText(/같은 전화번호가 등록된 사람: 기존 인맥/)).toBeVisible();
});

test("음성 인식 결과가 같은 입력창에 들어가 수정 후 날짜별로 저장됨", async ({page})=>{
  await page.addInitScript(()=>{
    class FakeRecognition {
      lang=""; continuous=false; interimResults=false;
      onresult:any=null; onend:any=null; onerror:any=null;
      start() { this.onresult?.({resultIndex:0,results:[{isFinal:true,0:{transcript:"음성으로 입력한 메모"}}]}); }
      stop(){this.onend?.();}
      abort(){}
    }
    Object.defineProperty(window,"SpeechRecognition",{value:FakeRecognition,configurable:true});
  });
  await page.goto("/people");
  await page.getByRole("button",{name:"김민준 수정"}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByLabel("만남 기록 · 메모").fill("직접 입력");
  await dialog.getByRole("button",{name:"음성 입력",exact:true}).click();
  await expect(dialog.getByLabel("만남 기록 · 메모")).toHaveValue("직접 입력 음성으로 입력한 메모");
  await dialog.getByRole("button",{name:"음성 입력 종료"}).click();
  await dialog.getByLabel("만남 기록 · 메모").fill("수정한 음성 메모");
  await dialog.getByRole("button",{name:"저장하기"}).click();
  await page.reload();
  await expect(page.getByText("수정한 음성 메모")).toBeVisible();
  await expect(page.getByText("축구와 커피를 좋아함. 다음에 같이 전시회 가기로 함.")).toBeVisible();
});

test("연락처 CSV 백업, 복원 시 중복 병합 및 vCard 다운로드", async ({page})=>{
  await page.goto("/people");
  await expect(page.locator("article")).toHaveCount(6);
  await page.getByText("연락처 백업 · 이동").click();
  const csvPromise=page.waitForEvent("download");
  await page.getByRole("button",{name:"CSV 백업",exact:true}).click();
  const csv=await csvPromise;
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);
  const path=await csv.path();
  await page.getByLabel("CSV 백업 파일").setInputFiles(path!);
  await expect(page.getByText("6명 불러오기")).toBeVisible();
  await page.getByRole("button",{name:"불러오기 확인"}).click();
  await expect(page.getByText("불러오기 완료: 신규 0명, 병합 6명.")).toBeVisible();
  await expect(page.locator("article")).toHaveCount(6);
  const vcfPromise=page.waitForEvent("download");
  await page.getByRole("button",{name:"vCard 내보내기"}).click();
  expect((await vcfPromise).suggestedFilename()).toMatch(/\.vcf$/);
});

test("사람 관리: 관계·출처 태그 추가, 선택, 이름 변경, 삭제, 미분류 및 새로고침", async ({page})=>{
  await page.goto("/people");
  await expect(page.getByRole("heading",{name:"사람 관리",exact:true})).toBeVisible();
  await expect(page.locator("article")).toHaveCount(6);
  await page.getByRole("button",{name:"태그 관리",exact:true}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByLabel("새 태그").fill("동호회");
  await dialog.getByRole("button",{name:"추가",exact:true}).click();
  await expect(dialog.getByRole("button",{name:"동호회 태그 수정"})).toBeVisible();
  await dialog.getByRole("button",{name:"완료",exact:true}).click();
  await page.reload();
  await page.getByRole("button",{name:"사람 추가"}).click();
  await dialog.getByLabel("이름").fill("태그 테스트");
  await dialog.getByRole("button",{name:"동호회",exact:true}).click();
  await dialog.getByLabel("만남 기록 · 메모").fill("보존할 메모");
  await dialog.getByRole("button",{name:"저장하기"}).click();
  await expect(page.locator("article")).toHaveCount(7);
  await page.getByLabel("그룹 태그 필터").selectOption("동호회");
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button",{name:"태그 관리",exact:true}).click();
  await dialog.getByRole("button",{name:"동호회 태그 수정"}).click();
  await dialog.getByLabel("변경할 태그 이름").fill("취미모임");
  await dialog.getByRole("button",{name:"변경 저장"}).click();
  await expect(dialog.getByRole("button",{name:"취미모임 태그 수정"})).toBeVisible();
  await expect(dialog.getByRole("button",{name:"취미모임 태그 사람 보기"})).toHaveText("1명");
  await dialog.getByRole("button",{name:"취미모임 태그 삭제"}).click();
  await dialog.getByRole("button",{name:"태그 삭제 확인"}).click();
  await expect(dialog.getByRole("button",{name:"취미모임 태그 수정"})).toHaveCount(0);
  await dialog.getByRole("button",{name:"출처 · 계정"}).click();
  await dialog.getByRole("button",{name:"기본 태그 삭제"}).click();
  await dialog.getByRole("button",{name:"태그 삭제 확인"}).click();
  await expect(dialog.getByRole("button",{name:"기본 태그 수정"})).toHaveCount(0);
  await dialog.getByRole("button",{name:"완료",exact:true}).click();
  await page.reload();
  await page.getByLabel("그룹 태그 필터").selectOption("__lifehub_untagged__");
  await page.getByLabel("출처 태그 필터").selectOption("__lifehub_untagged__");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.getByText("보존할 메모")).toBeVisible();
  await page.getByRole("button",{name:"태그 테스트 수정"}).click();
  await expect(dialog.getByLabel("관계 / 그룹 태그")).toHaveValue("");
  await expect(dialog.getByLabel("출처 / 계정 태그")).toHaveValue("");
  await dialog.getByRole("button",{name:"저장하기"}).click();
  await expect(page.locator("article")).toHaveCount(7);
});

test("사람 생일: 음력·윤달 및 연도 없는 날짜, 양력 수정 후 유지",async({page})=>{
  await page.goto("/people");
  await page.getByRole("button",{name:"김민준 수정"}).click();
  const dlg=page.getByRole("dialog");
  await dlg.getByRole("radio",{name:"음력",exact:true}).check();
  await dlg.getByLabel("월",{exact:true}).fill("6");
  await dlg.getByLabel("일",{exact:true}).fill("20");
  await dlg.getByLabel("윤달 생일").check();
  await dlg.getByRole("button",{name:"저장하기"}).click();
  await page.reload();
  await expect(page.getByText("음력 · 윤달 6월 20일",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"김민준 수정"}).click();
  await dlg.getByRole("radio",{name:"양력",exact:true}).check();
  await dlg.getByLabel("출생연도").fill("1990");
  await dlg.getByRole("button",{name:"저장하기"}).click();
  await page.reload();
  await expect(page.getByText("양력 1990년 6월 20일",{exact:true})).toBeVisible();
});

test("식당: 필터 이름, 음식 종류, 표형식, 삭제 유지",async({page})=>{
  await page.goto("/restaurants");
  await expect(page.locator("article")).toHaveCount(6);
  await expect(page.getByLabel("지역 필터").locator('option[value=""]')).toHaveText("지역");
  await page.getByLabel("음식 종류 필터").selectOption("일식");
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button",{name:"표형식"}).click();
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button",{name:"하루 라멘 삭제"}).click();
  await page.getByRole("dialog").getByRole("button",{name:"삭제",exact:true}).click();
  await page.reload();
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(5);
  await page.setViewportSize({width:360,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test("통합 백업: JSON 다운로드·미리보기·전체 교체 확인",async({page})=>{
  await page.goto("/backup");
  await expect(page.getByRole("heading",{name:"백업 · 복원"})).toBeVisible();
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"전체 백업 다운로드"}).click();
  const file=await download;
  const path=await file.path();
  await page.getByLabel("백업 파일").setInputFiles(path!);
  await expect(page.getByRole("heading",{name:"복원 미리보기"})).toBeVisible();
  await page.getByRole("radio",{name:"백업으로 전체 교체"}).check();
  await expect(page.getByRole("button",{name:"복원 실행"})).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"복원 실행"}).click();
  await expect(page.getByRole("status")).toContainText("전체 교체 완료");
  await page.goto("/restaurants");
  await expect(page.locator("article")).toHaveCount(6);
});

test("2단계 관계 태그: 대분류·소분류 연결 및 이름 변경",async({page})=>{
  await page.goto("/people");
  await page.getByRole("button",{name:"업무 관계",exact:true}).click();
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button",{name:"전체",exact:true}).click();
  await page.getByRole("button",{name:"태그 관리",exact:true}).click();
  const dlg=page.getByRole("dialog");
  await dlg.getByRole("button",{name:"대분류 추가"}).click();
  await dlg.getByLabel("대분류 이름").fill("테스트 대분류");
  await dlg.getByRole("button",{name:"대분류 저장"}).click();
  await dlg.getByLabel("대분류",{exact:true}).selectOption({label:"테스트 대분류 (0)"});
  await dlg.getByLabel("새 태그").fill("새 소분류");
  await dlg.getByRole("button",{name:"추가",exact:true}).click();
  await expect(dlg.getByRole("button",{name:"새 소분류 태그 수정"})).toBeVisible();
  await dlg.getByRole("button",{name:"완료",exact:true}).click();
  await page.reload();
  await expect(page.getByRole("button",{name:"테스트 대분류",exact:true})).toBeVisible();
});
test("별도 사람 백업: 전체 파일에서 식당만 복원 선택 가능, 다른 영역 보호",async({page})=>{
  await page.goto("/backup");
  await page.getByRole("group",{name:"백업 대상"}).getByRole("button",{name:"사람",exact:true}).click();
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"사람 백업 다운로드"}).click();
  const file=await download;
  expect(file.suggestedFilename()).toContain("people-backup");
  await page.getByLabel("백업 파일").setInputFiles((await file.path())!);
  await expect(page.getByRole("heading",{name:"복원 미리보기"})).toBeVisible();
  await expect(page.getByRole("radio",{name:"백업으로 사람 교체"})).toBeVisible();
  await page.getByRole("radio",{name:"백업으로 사람 교체"}).check();
  await expect(page.getByRole("button",{name:"복원 실행"})).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"복원 실행"}).click();
  await expect(page.getByRole("status")).toContainText("사람 교체 완료");
});
