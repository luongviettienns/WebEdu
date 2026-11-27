import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { join } from 'node:path';

const inspector = `http://127.0.0.1:${process.env.QA_MAIL_INSPECTOR_PORT || 4026}`;

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel(/Email đăng nhập/).fill(email);
  await page.locator('#login-password').fill('Password@123');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}

async function evidence(page: Page, info: TestInfo, name: string) {
  if (process.env.UX_EVIDENCE_DIR && info.project.name === 'desktop-chromium') {
    await page.screenshot({ path: join(process.env.UX_EVIDENCE_DIR, name + '.png') });
  }
}

test.beforeEach(async ({ request }) => {
  expect((await request.post(inspector + '/reseed')).ok()).toBeTruthy();
});

test('protects assessment and new question drafts and focuses missing metadata', async ({ page }, info) => {
  await login(page, 'teacher.lan@webedu.vn');
  await page.goto('/teacher/assessments');
  await page.getByRole('button', { name: '+ Tạo đề' }).click();
  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  const title = page.getByLabel('Tên đề');
  await expect(title).toBeFocused();
  await expect(title).toHaveAccessibleDescription('Nhập tên đề.');
  await evidence(page, info, '01-loi-o-ten-de');
  await title.fill('Đề kiểm thử giao diện');
  if (info.project.name === 'mobile-chromium') await page.getByRole('button', { name: 'Mở menu' }).click();
  let warned = false;
  page.once('dialog', async (dialog) => { warned = dialog.type() === 'confirm'; await dialog.dismiss(); });
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).locator('a[href="/teacher/classes"]').click();
  expect(warned).toBeTruthy();
  await expect(title).toHaveValue('Đề kiểm thử giao diện');
  if (info.project.name === 'mobile-chromium') await page.getByRole('button', { name: 'Đóng menu' }).click();
  await page.getByLabel('Khóa HSK').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  const question = page.getByLabel('Nội dung câu hỏi');
  await question.fill('Câu hỏi đang soạn');
  await page.getByRole('button', { name: /Danh sách đề/ }).click();
  const warning = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?' });
  await expect(warning).toBeVisible();
  await evidence(page, info, '02-canh-bao-cau-hoi-chua-luu');
  await warning.getByRole('button', { name: 'Hủy' }).click();
  await expect(question).toHaveValue('Câu hỏi đang soạn');
});

test('Escape closes teacher picker first and protects the class form', async ({ page }, info) => {
  await login(page, 'admin@webedu.vn');
  await page.goto('/admin/classes');
  await page.getByRole('button', { name: /Mở lớp học mới/ }).click();
  await page.locator('#class-code').fill('UX.01');
  await page.locator('#class-teacher').click();
  await page.getByRole('searchbox', { name: 'Tìm giáo viên phụ trách' }).press('Escape');
  await expect(page.locator('#class-teacher')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#class-code')).toHaveValue('UX.01');
  await page.keyboard.press('Escape');
  const warning = page.getByRole('dialog', { name: 'Đóng biểu mẫu khi chưa lưu?' });
  await expect(warning).toBeVisible();
  await evidence(page, info, '03-xac-nhan-dong-form-mo-lop');
  await warning.getByRole('button', { name: 'Hủy' }).click();
  await expect(page.locator('#class-code')).toHaveValue('UX.01');
});

test('enrollment focuses the invalid date and narrow schedules explain horizontal scrolling', async ({ page }, info) => {
  await login(page, 'admin@webedu.vn');
  await page.goto('/admin/classes');
  await page.getByRole('link', { name: 'Xem chi tiết lớp HSK1-K26-01' }).click();
  await page.getByRole('button', { name: /Thêm học viên vào lớp/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#enroll-search').fill('Minh Châu');
  await dialog.locator('label', { hasText: 'Lê Minh Châu' }).locator('input[type=checkbox]').check();
  const date = dialog.locator('#enroll-date');
  await date.fill('2099-01-01');
  await dialog.getByRole('button', { name: 'Thêm vào lớp (1)' }).click();
  await expect(date).toBeFocused();
  await expect(date).toHaveAccessibleDescription(/không được chọn ngày trong tương lai/);
  await evidence(page, info, '04-loi-ngay-vao-lop');
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('tab', { name: 'Lịch học' }).click();
  const hint = page.getByText('Vuốt ngang bảng để xem Chi tiết và Điểm danh.');
  await expect(hint).toBeVisible();
  if (process.env.UX_EVIDENCE_DIR && info.project.name === 'desktop-chromium') {
    await hint.scrollIntoViewIfNeeded();
    await evidence(page, info, '05-lich-hoc-man-hinh-hep');
  }
});

test('Word file chooser is keyboard-reachable and multiple courses require a selection', async ({ page }, info) => {
  await login(page, 'teacher.lan@webedu.vn');
  await page.goto('/teacher/assessments');
  await page.getByRole('button', { name: 'Tải đề Word' }).click();
  const course = page.getByLabel('Khóa HSK');
  await expect(course.locator('option')).toHaveCount(3);
  await expect(course).toHaveValue('');
  await page.getByLabel('Thời gian làm bài').focus();
  await page.keyboard.press('Tab');
  const input = page.getByLabel('Tải đề Word (.docx)', { exact: true });
  await expect(input).toBeFocused();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
  await chooser.setFiles(join(__dirname, 'fixtures', 'sample-questions.docx'));
  const submit = page.getByRole('button', { name: 'Tải đề lên' });
  await expect(submit).toBeDisabled();
  await evidence(page, info, '06-tep-word-va-chon-khoa');
  await course.selectOption({ index: 2 });
  await expect(submit).toBeEnabled();
});

test('student load errors offer a retry without claiming completed work', async ({ page }, info) => {
  await login(page, 'active.student@webedu.vn');
  for (const [route, url, filename] of [
    ['**/api/v1/progress/me*', '/student/results', '07-thu-lai-ket-qua'],
    ['**/api/v1/assignments/me*', '/student/assignments', '08-thu-lai-bai-tap'],
  ]) {
    await page.route(route, r => r.fulfill({
      status: 503, contentType: 'application/problem+json',
      body: JSON.stringify({ status: 503, detail: 'Tạm thời không tải được dữ liệu.' }),
    }));
    await page.goto(url);
    const error = page.getByRole('alert').filter({ hasText: 'Tạm thời không tải được dữ liệu.' });
    await expect(error).toBeVisible();
    if (url.endsWith('assignments')) {
      await page.getByRole('button', { name: /Cần làm/ }).click();
      await expect(page.getByText(/đã hoàn thành tất cả bài tập|Chưa có bài tập/)).toHaveCount(0);
    }
    await evidence(page, info, filename);
    await page.unroute(route);
    await error.getByRole('button', { name: 'Thử lại' }).click();
    await expect(error).toHaveCount(0);
  }
});

test('notification opens its destination while marking as read is still pending', async ({ page }, info) => {
  await login(page, 'active.student@webedu.vn');
  const id = 'e0ba05fe-41dd-44eb-8dce-d036680d91e1';
  const now = new Date().toISOString();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/api\/v1\/notifications\?/, r => r.fulfill({ json: {
    items: [{ id, type: 'GRADE_PUBLISHED', title: 'Điểm đã công bố', body: 'Bấm để xem kết quả',
      linkPath: '/student/results', isRead: false, readAt: null, createdAt: now }],
    unreadCount: 1, total: 1, page: 1, limit: 20, hasMore: false,
  } }));
  await page.route(`**/api/v1/notifications/${id}/read`, async r => {
    await gate;
    await r.fulfill({ json: { id, isRead: true, readAt: now } });
  });
  try {
    await page.goto('/student/overview');
    await page.getByTestId('notification-bell-button').click();
    await page.getByTestId('notification-item').click();
    await expect(page).toHaveURL(/\/student\/results$/, { timeout: 3000 });
    await expect(page.getByRole('heading', { name: 'Kết quả học tập & Tiến độ' })).toBeVisible();
    await evidence(page, info, '09-mo-thong-bao-ngay');
  } finally {
    release();
  }
});
