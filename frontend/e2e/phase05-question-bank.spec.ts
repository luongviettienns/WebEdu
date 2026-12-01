import { expect, request as playwrightRequest, test, type Page } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
const INSPECTOR_URL = `http://127.0.0.1:${process.env.QA_MAIL_INSPECTOR_PORT || 4026}`;
const FIXTURES = join(__dirname, 'fixtures');

async function reseedQaDatabase(): Promise<void> {
  const ctx = await playwrightRequest.newContext();
  try {
    const res = await ctx.post(`${INSPECTOR_URL}/reseed`);
    expect(res.ok(), 'QA environment /reseed must succeed').toBeTruthy();
  } finally {
    await ctx.dispose();
  }
}

async function loginThroughUi(page: Page, email: string, password = 'Password@123'): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/Email đăng nhập/i).fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}

async function openUpload(page: Page): Promise<void> {
  await page.goto('/teacher/assessments');
  await page.getByRole('button', { name: 'Tải đề Word' }).click();
  await expect(page.getByRole('heading', { name: 'Tải đề Word (.docx)' })).toBeVisible();
  await page.getByLabel('Cấp độ').selectOption({ index: 1 });
}

test.describe('Phase 5 — Question bank & import review', () => {
  test.beforeEach(async () => {
    await reseedQaDatabase();
  });

  test('CRUD one single-choice assessment', async ({ page }) => {
    await loginThroughUi(page, 'teacher.lan@webedu.vn');
    await page.goto('/teacher/assessments');
    await expect(page.getByRole('heading', { name: 'Ngân hàng đề' })).toBeVisible();

    await page.getByRole('button', { name: '+ Tạo đề' }).click();
    await page.getByLabel('Tên đề').fill('Đề trắc nghiệm HSK1');
    await page.getByLabel('Loại đề').selectOption('HOMEWORK');
    const levelSelect = page.getByLabel('Cấp độ');
    const levelValue = await levelSelect.locator('option').nth(1).getAttribute('value');
    if (levelValue) await levelSelect.selectOption(levelValue);
    await expect(page.getByText(/Lưu nháp để bắt đầu/)).toBeVisible();
    await page.getByRole('button', { name: 'Lưu nháp' }).click();

    await page.getByLabel('Nội dung câu hỏi').fill('你好吗？');
    await page.getByPlaceholder('Phương án A').fill('我很好');
    await page.getByPlaceholder('Phương án B').fill('谢谢');
    await page.getByLabel('Đáp án A').check();
    await page.getByRole('button', { name: 'Thêm câu' }).click();
    await expect(page.getByText('1. 你好吗？')).toBeVisible();

    const composer = page.getByRole('region', { name: 'Thêm câu hỏi mới' });
    await composer.getByRole('radio', { name: 'Nghe' }).click();
    const chooseAudio = composer.getByText('+ Chọn hoặc kéo thả file nghe', { exact: true });
    await chooseAudio.scrollIntoViewIfNeeded();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), chooseAudio.click()]);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await page.getByLabel('Tải audio').evaluate(input =>
      input instanceof HTMLInputElement && input.offsetParent === input.parentElement,
    )).toBeTruthy();
    await chooser.setFiles([]);
    await composer.getByLabel('Tải audio').setInputFiles({
      name: 'wrong.png',
      mimeType: 'image/png',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    });
    await expect(composer.getByText('Chỉ hỗ trợ file nghe (.mp3, .wav, .m4a) tối đa 20MB')).toBeVisible();
    await composer.getByLabel('Tải audio').setInputFiles({
      name: 'clip.mp3',
      mimeType: 'audio/mpeg',
      buffer: Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
    });
    await expect(composer.locator('audio')).toHaveCount(1);
    await composer.getByLabel('Nội dung câu hỏi').fill('Nghe đoạn hội thoại');
    await composer.getByRole('button', { name: 'Thêm câu' }).click();
    await expect(page.getByText('2. Nghe đoạn hội thoại')).toBeVisible();
  });

  test('legacy .doc and .pdf uploads show clear Word-only error', async ({ page }) => {
    await loginThroughUi(page, 'teacher.lan@webedu.vn');
    await openUpload(page);
    await page.getByLabel('Tải đề Word (.docx)').setInputFiles({
      name: 'de.doc',
      mimeType: 'application/msword',
      buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    });
    await expect(page.getByText('Chỉ hỗ trợ file Word (.docx) tối đa 20MB')).toBeVisible();

    await page.getByLabel('Tải đề Word (.docx)').setInputFiles({
      name: 'de.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n'),
    });
    await expect(page.getByText('Chỉ hỗ trợ file Word (.docx) tối đa 20MB')).toBeVisible();
  });

  test('pre-validates duration and oversized image before calling import API', async ({ page }) => {
    await loginThroughUi(page, 'teacher.lan@webedu.vn');
    await openUpload(page);

    let importCalls = 0;
    await page.route('**/api/assessments/import', (route) => {
      importCalls += 1;
      return route.continue();
    });

    await page.getByLabel('Thời gian làm bài').fill('0');
    await page.getByLabel('Tải đề Word (.docx)').setInputFiles(join(FIXTURES, 'sample-questions.docx'));
    await page.getByRole('button', { name: 'Tải đề lên' }).click();
    await expect(page.getByText('Thời gian làm bài phải là số nguyên từ 1 đến 1440 phút')).toBeVisible();
    expect(importCalls).toBe(0);

    await page.getByLabel('Thời gian làm bài').fill('');
    await page.getByLabel('Thêm hình').setInputFiles({
      name: 'huge.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(5 * 1024 * 1024 + 10, 0x89),
    });
    await expect(page.getByText('Ảnh "huge.png" phải khác rỗng và không vượt quá 5MB')).toBeVisible();
  });

  test('publish is blocked while imported questions still need review', async ({ page }) => {
    await loginThroughUi(page, 'teacher.lan@webedu.vn');
    await openUpload(page);
    await page.getByLabel('Tải đề Word (.docx)').setInputFiles(join(FIXTURES, 'sample-questions.docx'));
    await page.getByRole('button', { name: 'Tải đề lên' }).click();
    await expect(page.getByRole('button', { name: 'Kiểm tra đề' })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText('Nhận diện 3 câu; 1 câu cần kiểm tra')).toBeVisible();
    await page.getByRole('button', { name: 'Kiểm tra đề' }).click();
    await expect(page.getByRole('button', { name: 'Phát hành' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Thêm câu' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lưu nháp' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Xem trước như HV' })).toBeVisible();
  });

  test('regenerates unused option ID after middle delete, edits points, and reorders with Xuống', async ({
    page,
  }) => {
    await loginThroughUi(page, 'teacher.lan@webedu.vn');
    await page.goto('/teacher/assessments');
    await page.getByRole('button', { name: '+ Tạo đề' }).click();
    await page.getByLabel('Tên đề').fill('Đề test thứ tự và phương án');
    await page.getByLabel('Loại đề').selectOption('HOMEWORK');
    const levelSelect = page.getByLabel('Cấp độ');
    const levelValue = await levelSelect.locator('option').nth(1).getAttribute('value');
    if (levelValue) await levelSelect.selectOption(levelValue);
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await expect(page.getByText('Đã lưu nháp')).toBeVisible();

    const composer = page.getByRole('region', { name: 'Thêm câu hỏi mới' });
    await composer.getByLabel('Nội dung câu hỏi').fill('Câu 1 đầu tiên');
    await composer.getByRole('button', { name: '+ Thêm phương án' }).click();
    await composer.getByPlaceholder('Phương án A').fill('Đáp án đúng');
    await composer.getByPlaceholder('Phương án B').fill('Phương án giữa sẽ xóa');
    await composer.getByPlaceholder('Phương án C').fill('Phương án C giữ lại');

    await composer.getByRole('button', { name: 'Xóa', exact: true }).nth(1).click();
    await expect(composer.getByPlaceholder('Phương án B')).toHaveCount(0);
    await expect(composer.getByPlaceholder('Phương án C')).toHaveValue('Phương án C giữ lại');

    await composer.getByRole('button', { name: '+ Thêm phương án' }).click();
    await expect(composer.getByPlaceholder('Phương án B')).toHaveCount(1);
    await expect(composer.getByPlaceholder('Phương án C')).toHaveValue('Phương án C giữ lại');
    await composer.getByPlaceholder('Phương án B').fill('Phương án B mới');
    await composer.getByLabel('Đáp án A').check();
    await composer.getByLabel('Điểm', { exact: true }).fill('2');
    await composer.getByRole('button', { name: 'Thêm câu' }).click();
    await expect(page.getByText('1. Câu 1 đầu tiên')).toBeVisible();

    await composer.getByLabel('Nội dung câu hỏi').fill('Câu 2 thứ hai');
    await composer.getByPlaceholder('Phương án A').fill('Lựa chọn 1');
    await composer.getByPlaceholder('Phương án B').fill('Lựa chọn 2');
    await composer.getByLabel('Đáp án A').check();
    await composer.getByRole('button', { name: 'Thêm câu' }).click();
    await expect(page.getByText('2. Câu 2 thứ hai')).toBeVisible();

    const card1 = page.getByRole('article', { name: 'Câu 1' });
    await card1.getByLabel('Điểm câu 1').fill('3.5');
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await expect(page.getByText('Đã lưu nháp')).toBeVisible();

    await card1.getByRole('button', { name: 'Xuống' }).click();
    await expect(page.getByText('1. Câu 2 thứ hai')).toBeVisible();
    await expect(page.getByText('2. Câu 1 đầu tiên')).toBeVisible();
    await expect(page.getByLabel('Điểm câu 2')).toHaveValue('3.5');

    await page.reload();
    await page
      .locator('tr', { hasText: 'Đề test thứ tự và phương án' })
      .getByRole('button', { name: 'Sửa' })
      .click();
    await expect(page.getByText('1. Câu 2 thứ hai')).toBeVisible();
    await expect(page.getByText('2. Câu 1 đầu tiên')).toBeVisible();
    await expect(page.getByLabel('Điểm câu 2')).toHaveValue('3.5');
  });

  test('ImportReviewPane persists edited title and question points across reload and confirms needsReview', async ({
    page,
  }) => {
    await loginThroughUi(page, 'teacher.lan@webedu.vn');
    await openUpload(page);
    await page.getByLabel('Tải đề Word (.docx)').setInputFiles(join(FIXTURES, 'sample-questions.docx'));
    await page.getByRole('button', { name: 'Tải đề lên' }).click();
    await expect(page.getByRole('button', { name: 'Kiểm tra đề' })).toBeVisible({ timeout: 25_000 });
    await page.getByRole('button', { name: 'Kiểm tra đề' }).click();
    await expect(page.getByRole('button', { name: 'Phát hành' })).toBeDisabled();

    await page.getByLabel('Tên đề').fill('Đề nhập đã sửa tên');
    await page.getByLabel('Điểm câu 1').fill('2.5');
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await expect(page.getByText('Đã lưu nháp')).toBeVisible();

    await page.reload();
    await page
      .locator('tr', { hasText: 'Đề nhập đã sửa tên' })
      .getByRole('button', { name: 'Duyệt' })
      .click();
    await expect(page.getByLabel('Tên đề')).toHaveValue('Đề nhập đã sửa tên');
    await expect(page.getByLabel('Điểm câu 1')).toHaveValue('2.5');
    await expect(page.getByRole('button', { name: 'Phát hành' })).toBeDisabled();

    const card3 = page.getByRole('article', { name: 'Câu 3' });
    await expect(card3.getByText('Cần kiểm tra')).toBeVisible();
    await card3.getByLabel('Đáp án A').check();
    await card3.getByRole('button', { name: 'Lưu & xác nhận' }).click();
    await expect(card3.getByText('Cần kiểm tra')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Phát hành' })).toBeEnabled();

    await page.getByRole('button', { name: 'Phát hành' }).click();
    await expect(
      page.locator('tr', { hasText: 'Đề nhập đã sửa tên' }).getByText('Đã phát hành'),
    ).toBeVisible();
  });

  test('ImportReviewPane keeps OriginalPaperPreview and actions sticky on deep scroll and jumps on click', async ({
    page,
  }, testInfo) => {
    await loginThroughUi(page, 'teacher.lan@webedu.vn');
    await openUpload(page);
    await page.getByLabel('Tên đề').fill('Đề kiểm tra sticky đối chiếu');
    await page.getByLabel('Tải đề Word (.docx)').setInputFiles(join(FIXTURES, 'sample-questions.docx'));
    await page.getByRole('button', { name: 'Tải đề lên' }).click();
    await expect(page.getByRole('button', { name: 'Kiểm tra đề' })).toBeVisible({ timeout: 25_000 });

    const origin = new URL(page.url()).origin;
    const listRes = await page.request.get(`${API_BASE_URL}/assessments?search=sticky`);
    const found = ((await listRes.json()) as { items: Array<{ id: string; title: string }> }).items[0]!;
    for (let i = 4; i <= 12; i += 1) {
      const res = await page.request.post(`${API_BASE_URL}/assessments/${found.id}/questions`, {
        headers: { Origin: origin },
        data: {
          type: 'SINGLE_CHOICE',
          prompt: `Câu hỏi bổ sung số ${i}`,
          points: 1,
          payload: {
            options: [
              { id: 'a', text: 'Phương án A' },
              { id: 'b', text: 'Phương án B' },
            ],
            correctOptionIds: ['a'],
          },
        },
      });
      expect(res.ok()).toBeTruthy();
    }

    await page.goto('/teacher/assessments');
    await page.locator('tr', { hasText: 'Đề kiểm tra sticky đối chiếu' }).getByRole('button', { name: 'Duyệt' }).click();
    const card12 = page.getByRole('article', { name: 'Câu 12', exact: true });
    await expect(card12).toBeVisible();
    await card12.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    if (testInfo.project.name === 'desktop-chromium') {
      const publishBtn = page.getByRole('button', { name: 'Phát hành' });
      const publishBox = await publishBtn.boundingBox();
      expect(publishBox).not.toBeNull();
      expect(publishBox!.y).toBeGreaterThanOrEqual(55);
      expect(publishBox!.y).toBeLessThan(240);

      const origAside = page.locator('aside[aria-label="Đề gốc đối chiếu"]');
      const origBox = await origAside.boundingBox();
      const topbarBox = await page.locator('header').first().boundingBox();
      const sidebarBox = await page.locator('aside[aria-label="Điều hướng thanh bên"]').first().boundingBox();
      expect(origBox).not.toBeNull();
      expect(origBox!.y).toBeGreaterThan(100);
      expect(origBox!.y).toBeLessThan(260);
      expect(topbarBox!.y).toBe(0);
      expect(sidebarBox!.y).toBe(0);
      expect(Math.round(sidebarBox!.y + sidebarBox!.height)).toBe(900);

      if (process.env.UX_EVIDENCE_DIR) {
        await page.screenshot({ path: join(process.env.UX_EVIDENCE_DIR, 'review-scrolled-12.png') });
      }

      await origAside.getByRole('button', { name: /Câu 2/ }).click();
      const card2 = page.getByRole('article', { name: 'Câu 2', exact: true });
      const stickyBar = publishBtn.locator('xpath=ancestor::div[contains(@class,"lg:sticky")]');
      await expect
        .poll(async () => {
          const [card2Box, stickyBarBox] = await Promise.all([card2.boundingBox(), stickyBar.boundingBox()]);
          return card2Box && stickyBarBox ? card2Box.y - (stickyBarBox.y + stickyBarBox.height) : -999;
        })
        .toBeGreaterThanOrEqual(-4);

      if (process.env.UX_EVIDENCE_DIR) {
        await page.screenshot({ path: join(process.env.UX_EVIDENCE_DIR, 'review-jumped-2.png') });
      }
    } else {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBeTruthy();
      if (process.env.UX_EVIDENCE_DIR) {
        await page.screenshot({ path: join(process.env.UX_EVIDENCE_DIR, 'review-mobile-scrolled.png') });
      }
    }
  });

  test('distributes total points evenly for flat and sectioned assessments while allowing custom points', async ({
    page,
  }, testInfo) => {
    await loginThroughUi(page, 'teacher.lan@webedu.vn');
    await page.goto('/teacher/assessments');
    await page.getByRole('button', { name: '+ Tạo đề' }).click();
    await page.getByLabel('Tên đề').fill('Đề kiểm tra chia điểm tự động');
    await page.getByLabel('Loại đề').selectOption('HOMEWORK');
    await page.getByLabel('Cấp độ').selectOption('HSK2');
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await expect(page.getByText('Đã lưu nháp')).toBeVisible();

    const origin = new URL(page.url()).origin;
    const listRes = await page.request.get(`${API_BASE_URL}/assessments?search=chia`);
    const created = ((await listRes.json()) as { items: Array<{ id: string }> }).items[0]!;
    for (let i = 1; i <= 3; i += 1) {
      const addRes = await page.request.post(`${API_BASE_URL}/assessments/${created.id}/questions`, {
        headers: { Origin: origin },
        data: {
          type: 'SINGLE_CHOICE',
          prompt: `Câu trắc nghiệm ${i}`,
          points: 1,
          payload: {
            options: [
              { id: 'a', text: 'Đúng' },
              { id: 'b', text: 'Sai' },
            ],
            correctOptionIds: ['a'],
          },
        },
      });
      expect(addRes.ok()).toBeTruthy();
    }

    await page.goto('/teacher/assessments');
    await page.locator('tr', { hasText: 'Đề kiểm tra chia điểm tự động' }).getByRole('button', { name: 'Sửa' }).click();

    const totalInput = page.getByLabel('Tổng điểm toàn đề');
    await expect(totalInput).toBeVisible();
    await totalInput.fill('10');
    const wholeDistBar = totalInput.locator('xpath=ancestor::div[contains(@class,"rounded-lg")]').first();
    await wholeDistBar.getByRole('button', { name: 'Chia đều' }).click();
    await expect(wholeDistBar.getByText('Hiện tại: 10đ / 3 câu')).toBeVisible();
    await expect(page.getByLabel('Điểm câu 1')).toHaveValue('3.25');
    await expect(page.getByLabel('Điểm câu 2')).toHaveValue('3.25');
    await expect(page.getByLabel('Điểm câu 3')).toHaveValue('3.5');

    // Cho phép giáo viên tùy chỉnh điểm từng câu riêng
    await page.getByLabel('Điểm câu 1').fill('4');
    await page.getByRole('article', { name: 'Câu 1', exact: true }).getByRole('button', { name: 'Lưu câu' }).click();
    await expect(wholeDistBar.getByText('Hiện tại: 10.75đ / 3 câu')).toBeVisible();

    // Khi có cấp bài: chia riêng từng bài vẫn giữ nguyên khả năng chia toàn đề và sửa từng câu
    await page.getByRole('button', { name: '+ Thêm bài / phần mới' }).click();
    const secBlock = page.locator('section[data-section-block]').first();
    await expect(secBlock).toBeVisible();
    await page.getByLabel('Chuyển bài cho câu 1').selectOption({ index: 1 });
    await page.getByLabel('Chuyển bài cho câu 2').selectOption({ index: 1 });

    const secTotalInput = secBlock.getByLabel('Tổng điểm bài 1');
    await expect(secTotalInput).toBeVisible();
    await secTotalInput.fill('5');
    const secDistBar = secTotalInput.locator('xpath=ancestor::div[contains(@class,"rounded-lg")]').first();
    await secDistBar.getByRole('button', { name: 'Chia đều' }).click();
    await expect(secDistBar.getByText('Hiện tại: 5đ / 2 câu')).toBeVisible();
    await expect(page.getByLabel('Điểm câu 1')).toHaveValue('2.5');
    await expect(page.getByLabel('Điểm câu 2')).toHaveValue('2.5');
    await expect(page.getByLabel('Điểm câu 3')).toHaveValue('3.5');
    await expect(wholeDistBar.getByText('Hiện tại: 8.5đ / 3 câu')).toBeVisible();

    if (testInfo.project.name === 'desktop-chromium' && process.env.UX_EVIDENCE_DIR) {
      await page.screenshot({ path: join(process.env.UX_EVIDENCE_DIR, 'distribute-points-sectioned.png') });
    }
  });

  test('attaching one section audio resolves child LISTENING questions, publishes, and avoids missing-audio noise for students', async ({
    page,
  }, testInfo) => {
    await loginThroughUi(page, 'teacher.lan@webedu.vn');
    await page.goto('/teacher/assessments');
    await page.getByRole('button', { name: '+ Tạo đề' }).click();
    await page.getByLabel('Tên đề').fill('Đề nghe audio chung bài');
    await page.getByLabel('Loại đề').selectOption('HOMEWORK');
    await page.getByLabel('Cấp độ').selectOption('HSK2');
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await expect(page.getByText('Đã lưu nháp')).toBeVisible();

    await page.getByRole('button', { name: '+ Thêm bài / phần mới' }).click();
    const secBlock = page.locator('section[data-section-block]').first();
    await secBlock.getByLabel('Media chung bài 1').selectOption('AUDIO');
    await secBlock.getByLabel('Tải audio').setInputFiles({
      name: 'shared-part1.mp3',
      mimeType: 'audio/mpeg',
      buffer: Buffer.concat([Buffer.from('ID3'), Buffer.from([0x04, 0x00, 0x00]), Buffer.alloc(128, 2)]),
    });
    await expect(secBlock.getByText('Đã lưu thông tin bài').or(page.getByText('Đã lưu thông tin bài'))).toBeVisible();

    const composer = secBlock.getByRole('region', { name: 'Thêm câu hỏi mới' });
    await composer.getByRole('radio', { name: 'Nghe' }).click();
    await expect(composer.getByText(/dùng file nghe chung của bài/i)).toBeVisible();
    await composer.getByRole('button', { name: /\+ Thêm phương án trắc nghiệm/ }).click();

    await composer.getByLabel('Nội dung câu hỏi').fill('Nghe câu 1 chọn đúng');
    await composer.getByPlaceholder('Phương án A').fill('Đáp án 1A');
    await composer.getByPlaceholder('Phương án B').fill('Đáp án 1B');
    await composer.getByLabel('Đáp án A').check();
    await composer.getByRole('button', { name: 'Thêm câu' }).click();
    await expect(secBlock.getByText('1. Nghe câu 1 chọn đúng')).toBeVisible();

    await composer.getByRole('button', { name: /\+ Thêm phương án trắc nghiệm/ }).click();
    await composer.getByLabel('Nội dung câu hỏi').fill('Nghe câu 2 chọn đúng');
    await composer.getByPlaceholder('Phương án A').fill('Đáp án 2A');
    await composer.getByPlaceholder('Phương án B').fill('Đáp án 2B');
    await composer.getByLabel('Đáp án B').check();
    await composer.getByRole('button', { name: 'Thêm câu' }).click();
    await expect(secBlock.getByText('2. Nghe câu 2 chọn đúng')).toBeVisible();

    // Bỏ audio chung -> 2 câu nghe không có audio riêng tự bật Cần kiểm tra & chặn Phát hành
    await secBlock.getByLabel('Media chung bài 1').selectOption('NONE');
    await expect(secBlock.locator('[data-needs-review="true"]')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Phát hành' })).toBeDisabled();

    // Gắn lại 1 file audio chung -> tự động xóa Cần kiểm tra ở cả 2 câu & mở nút Phát hành
    await secBlock.getByLabel('Media chung bài 1').selectOption('AUDIO');
    await secBlock.getByLabel('Chọn audio có sẵn').first().selectOption({ index: 1 });
    await expect(secBlock.locator('[data-needs-review="true"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Phát hành' })).toBeEnabled();

    if (testInfo.project.name === 'desktop-chromium' && process.env.UX_EVIDENCE_DIR) {
      await page.screenshot({ path: join(process.env.UX_EVIDENCE_DIR, 'shared-section-audio-editor.png') });
    }

    await page.getByRole('button', { name: 'Phát hành' }).click();
    await expect(page.getByText('Đã phát hành đề')).toBeVisible();
    await page.getByRole('button', { name: '← Danh sách đề' }).click();
    await expect(
      page.locator('tr', { hasText: 'Đề nghe audio chung bài' }).getByText('Đã phát hành'),
    ).toBeVisible();

    const origin = new URL(page.url()).origin;
    const assessmentsRes = await page.request.get(`${API_BASE_URL}/assessments?search=audio`);
    const published = ((await assessmentsRes.json()) as { items: Array<{ id: string }> }).items[0]!;
    const classesRes = await page.request.get(`${API_BASE_URL}/classes`);
    const classId = ((await classesRes.json()) as { items: Array<{ id: string; code: string }> }).items.find(
      ({ code }) => code === 'HSK2-K26-01',
    )!.id;
    const assignRes = await page.request.post(`${API_BASE_URL}/assessments/${published.id}/assign`, {
      headers: { Origin: origin },
      data: { classIds: [classId], dueAt: new Date(Date.now() + 3_600_000).toISOString() },
    });
    expect(assignRes.ok()).toBeTruthy();
    const assignmentId = ((await assignRes.json()) as { items: Array<{ id: string }> }).items[0]!.id;

    await page.request.post(`${API_BASE_URL}/auth/logout`, { headers: { Origin: origin } });
    await loginThroughUi(page, 'active.student@webedu.vn');
    await page.goto(`/student/assignments/${assignmentId}`);
    await expect(page.getByText('Nghe câu 1 chọn đúng')).toBeVisible();
    await expect(page.locator('audio')).toHaveCount(1);
    await expect(page.getByText('Không có file âm thanh đính kèm.')).toHaveCount(0);

    if (testInfo.project.name === 'desktop-chromium' && process.env.UX_EVIDENCE_DIR) {
      await page.screenshot({ path: join(process.env.UX_EVIDENCE_DIR, 'student-shared-section-audio.png') });
    }
  });
});
